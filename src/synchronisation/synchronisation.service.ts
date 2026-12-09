import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { IdentityPrisma, StructurePrisma, SubscriptionPrisma } from "../prisma/prisma.services";
import { EtapeRefusee, maintenant, ts } from "../provisionnement/contexte";
import { lireSnapshot, type Snapshot } from "../provisionnement/snapshot";
import { CatalogueDroits } from "../workflow/composition/catalogue-droits";
import { ActionSync, ecrit, PERIMETRES, resumer, signature } from "./actions";
import { ContexteSync, SNAPSHOT_VIDE } from "./contexte-sync";
import { etatReferentiels } from "./perimetre-referentiels";
import { etatRole } from "./perimetre-roles";
import {
  estRefus, json, lireSignature, MAX_ACTIONS_STOCKEES, MODE, normaliser, perimetres, refus, resultatDryRun, STATUT,
  VALIDITE_DRY_RUN_MS, VERROU_SYNCHRO, versDto, versResume,
} from "./synchronisation.lecture";

const vivant = { OR: [{ isDeleted: false }, { isDeleted: null }] };
const sansAbonnement = (cid: number) => new NotFoundException(`La société ${cid} n’a pas d’abonnement en cours.`);

/**
 * Catalogue sync of a company (port of SynchronisationHandlers, D-60/D-62). Perimeters droits, parametres, referentiels,
 * roles; `tout` = the four in that order. Dry run: the diff, written only as its own synchronisations row (dry_run, Termine)
 * with a signature. Run: refused unless it names a dry run of the same company and perimeter, at most 30 min old, whose
 * signature equals the diff recomputed now; one run per company (advisory lock 842115); then recomputes: apres.reste = writes
 * still pending. Never deletes tenant data. catalogue_version stays NULL.
 */
@Injectable()
export class SynchronisationService {
  private readonly journal = new Logger("Synchronisation");
  constructor(private readonly abonnement: SubscriptionPrisma, private readonly identite: IdentityPrisma, private readonly structure: StructurePrisma) {}

  /** The company's live subscription (not deleted, end_at >= now, latest first). */
  private abonnementVivant(cid: number) {
    return this.abonnement.subscription.findFirst({
      where: { companyId: cid, ...vivant, endAt: { gte: maintenant() } }, orderBy: { id: "desc" },
      select: { id: true, packageId: true, subscriptionRequestId: true } });
  }

  private async contexte(cid: number, appliquer: boolean): Promise<ContexteSync | null> {
    const abonne = await this.abonnementVivant(cid);
    if (!abonne) return null;
    const d = await this.abonnement.subscriptionRequest.findUnique({ where: { id: abonne.subscriptionRequestId }, select: { snapshot: true } });
    let snapshot: Snapshot = SNAPSHOT_VIDE;
    try { if (d?.snapshot) snapshot = lireSnapshot(abonne.subscriptionRequestId, d.snapshot); } catch { snapshot = SNAPSHOT_VIDE; }
    return new ContexteSync(this.abonnement, this.identite, this.structure, this.journal, cid, abonne, snapshot,
      await CatalogueDroits.charger(this.abonnement), appliquer);
  }

  /** Diff of every perimeter, nothing written; null = company without subscription. */
  private async diff(cid: number, p: string): Promise<ActionSync[] | null> {
    const ctx = await this.contexte(cid, false);
    if (!ctx) return null;
    const actions: ActionSync[] = [];
    for (const x of perimetres(p)) actions.push(...(await x.traiter(ctx)));
    return actions;
  }

  dryRun(cid: number, perimetre?: string) {
    return refus(async () => {
      const p = normaliser(perimetre);
      const debut = maintenant();
      const actions = await this.diff(cid, p);
      if (!actions) throw sansAbonnement(cid);
      const ligne = await this.abonnement.synchronisation.create({ data: {
        companyId: cid, mode: MODE.dryRun, perimetre: p, statut: STATUT.termine, debut, fin: maintenant(), createdAt: debut,
        resultat: resultatDryRun(actions) as never } });
      return versDto(ligne);
    });
  }

  run(cid: number, perimetre: string | undefined, dryRunId: number) {
    return refus(async () => {
      const p = normaliser(perimetre);
      if (!(await this.abonnementVivant(cid))) throw sansAbonnement(cid);
      // A provisioning run of the company still in progress writes the same rows: no sync meanwhile.
      if (await this.abonnement.provisioning.count({ where: { companyId: cid, statut: "EnCours", ...vivant } }))
        throw new EtapeRefusee(`Un provisionnement de la société ${cid} est en cours : attendez sa fin avant de synchroniser.`);
      const dry = await this.abonnement.synchronisation.findFirst({ where: { id: dryRunId, companyId: cid, ...vivant } });
      if (!dry || dry.mode !== MODE.dryRun || dry.statut !== STATUT.termine)
        throw new EtapeRefusee(`Dry run ${dryRunId} introuvable pour la société ${cid} : lancez un dry run.`);
      if (dry.perimetre !== p) throw new EtapeRefusee(`Le dry run ${dry.id} porte sur « ${dry.perimetre} », pas sur « ${p} ».`);
      if (Date.now() - (dry.fin ?? dry.debut).getTime() > VALIDITE_DRY_RUN_MS)
        throw new EtapeRefusee(`Le dry run ${dry.id} a plus de 30 minutes : relancez un dry run.`);
      const signatureDry = lireSignature(dry.resultat);
      // One run per company: transaction-level advisory lock held for the whole run (same key space as the .NET session lock).
      const id = await this.abonnement.$transaction(async (verrou) => {
        const [r] = await verrou.$queryRawUnsafe<{ ok: boolean }[]>(`SELECT pg_try_advisory_xact_lock(${VERROU_SYNCHRO}, $1::int) AS ok`, cid);
        if (!r?.ok) throw new EtapeRefusee(`Une synchronisation de la société ${cid} est déjà en cours.`);
        await this.marquerInterrompues(cid); // lock held: no other run of this company is alive
        return this.executerRun(cid, p, dry.id, signatureDry);
      }, { timeout: 1_800_000, maxWait: 30_000 });
      return versDto(await this.abonnement.synchronisation.findUniqueOrThrow({ where: { id } }));
    });
  }

  /** Run rows of this company left EnCours by a stopped process become Echec. Called only with the lock held. */
  private marquerInterrompues(cid: number) {
    return this.abonnement.$executeRawUnsafe(
      `UPDATE synchronisations SET statut = 'Echec', fin = $1::timestamp, is_updated = true, updated_at = $1::timestamp,
              resultat = coalesce(resultat, '{}'::jsonb) || jsonb_build_object('erreur', 'Interrompue (processus arrêté)')
        WHERE company_id = $2 AND mode = 'run' AND statut = 'EnCours' AND is_deleted IS NOT TRUE`, ts(maintenant()), cid);
  }

  private async executerRun(cid: number, p: string, dryRunId: number, signatureDry: string | null): Promise<number> {
    const avant = await this.diff(cid, p);
    if (!avant) throw sansAbonnement(cid);
    if (signatureDry == null || signature(avant) !== signatureDry)
      throw new EtapeRefusee("Le catalogue ou la société a changé depuis le dry run : relancez un dry run et relisez l’écart avant d’appliquer.");
    const debut = maintenant();
    const ligne = await this.abonnement.synchronisation.create({ data: {
      companyId: cid, mode: MODE.run, perimetre: p, statut: STATUT.enCours, debut, createdAt: debut,
      resultat: json({ dry_run_id: dryRunId, signature: signatureDry }) as never } });
    try {
      const ctx = await this.contexte(cid, true);
      if (!ctx) throw new EtapeRefusee(`La société ${cid} n’a plus d’abonnement.`);
      const appliquees: ActionSync[] = [];
      for (const x of perimetres(p)) appliquees.push(...(await x.traiter(ctx)));
      // Recompute check: what a new dry run would still write.
      const apres = (await this.diff(cid, p)) ?? [];
      await this.terminer(ligne.id, STATUT.termine, {
        dry_run_id: dryRunId, signature: signatureDry, resume: resumer(appliquees), actions_total: appliquees.length,
        actions: appliquees.slice(0, MAX_ACTIONS_STOCKEES), apres: { reste: apres.filter(ecrit).length, resume: resumer(apres) } });
    } catch (e) {
      const refuse = estRefus(e);
      const message = refuse ? (e as Error).message : "Erreur technique pendant la synchronisation. Détail dans le journal du serveur.";
      if (refuse) this.journal.warn(`Synchronisation société ${cid} refusée : ${message}`);
      else this.journal.error(`Synchronisation société ${cid} en échec`, (e as Error)?.stack ?? String(e));
      await this.terminer(ligne.id, STATUT.echec, { dry_run_id: dryRunId, signature: signatureDry, erreur: message });
    }
    return ligne.id;
  }

  private async terminer(id: number, statut: string, resultat: unknown) {
    const fin = maintenant();
    await this.abonnement.synchronisation.update({ where: { id }, data: { statut, fin, resultat: json(resultat) as never, isUpdated: true, updatedAt: fin } });
  }

  async historique(cid: number) {
    if (!(await this.abonnementVivant(cid)) && !(await this.abonnement.synchronisation.count({ where: { companyId: cid, ...vivant } })))
      throw new NotFoundException(`La société ${cid} n’a ni abonnement en cours ni synchronisation.`);
    const lignes = await this.abonnement.synchronisation.findMany({ where: { companyId: cid, ...vivant }, orderBy: { id: "desc" }, take: 50 });
    return lignes.map(versResume);
  }

  async detail(cid: number, id: number) {
    const s = await this.abonnement.synchronisation.findFirst({ where: { id, companyId: cid, ...vivant } });
    if (!s) throw new NotFoundException(`Synchronisation ${id} introuvable pour la société ${cid}.`);
    return versDto(s);
  }

  /** Read-only « État actuel » of referentiels or roles; nothing written, no history row. */
  etat(cid: number, perimetre?: string) {
    return refus(async () => {
      const p = perimetre?.trim().toLowerCase();
      if (p !== PERIMETRES.referentiels && p !== PERIMETRES.roles)
        throw new EtapeRefusee(`Périmètre d’état inconnu : « ${perimetre ?? ""} ». Valeurs : referentiels, roles.`);
      const ctx = await this.contexte(cid, false);
      if (!ctx) throw sansAbonnement(cid);
      return p === PERIMETRES.referentiels
        ? { perimetre: p, referentiels: await etatReferentiels(ctx), role: null }
        : { perimetre: p, referentiels: null, role: await etatRole(ctx) };
    });
  }
}
