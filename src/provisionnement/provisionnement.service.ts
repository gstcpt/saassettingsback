import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { IdentityPrisma, StructurePrisma, SubscriptionPrisma } from "../prisma/prisma.services";
import { Contexte, EtapeRefusee, maintenant } from "./contexte";
import { CourseLue, Courses } from "./courses";
import { executerSaga, PLAN } from "./saga";
import { definirMotDePasse, genererMotDePasse } from "./secrets";
import { lireSnapshot, Snapshot } from "./snapshot";
import { dto, interrompue, type DemandeLue } from "./provisionnement.dto";

/** Approval, retry, status and password regeneration of the provisioning saga (port of ProvisioningHandlers). */
@Injectable()
export class ProvisionnementService {
  private readonly journal = new Logger("Provisionnement");
  constructor(
    private readonly abonnement: SubscriptionPrisma,
    private readonly identite: IdentityPrisma,
    private readonly structure: StructurePrisma,
    private readonly courses: Courses,
  ) {}

  approuver(id: number, prixTotal?: number, existingCompanyId?: number, echecForce?: number) {
    return refus(async () => {
      const d = await this.demande(id);
      if (!d.snapshot)
        throw new EtapeRefusee(`La demande ${id} n’a pas de snapshot (ancienne demande, pack seul) : elle ne peut pas être approuvée par le provisionnement. Recréez-la avec une composition (package ou sélection).`);
      const snap = lireSnapshot(id, d.snapshot);
      const s = d.status ?? "Pending";
      if (s === "Provisioning" || s === "Active") {
        const c = await this.courses.derniere(id);
        if (c) return dto(c, d, null, false);
        throw new EtapeRefusee(`La demande ${id} est à l’état ${s} sans course de provisionnement.`);
      }
      if (s === "ProvisioningFailed") return this.relancerInterne(id, echecForce);
      if (!["Pending", "Submitted", "UnderReview"].includes(s))
        throw new EtapeRefusee(`La demande ${id} est à l’état ${s} : elle ne s’approuve pas.`);
      if (snap.prix.regle === "sur_devis" || snap.prix.total == null) {
        if (prixTotal == null || !(prixTotal > 0)) throw new EtapeRefusee("Demande sur devis : saisissez le total (TND HT, > 0) pour approuver.");
        d.prixTotal = Math.round(prixTotal * 1000) / 1000;
        await this.abonnement.subscriptionRequest.update({ where: { id }, data: { prixTotal: d.prixTotal, updatedAt: maintenant() } });
      } else if (prixTotal != null)
        throw new EtapeRefusee(`Le prix de cette demande est calculé par le serveur (${Number(snap.prix.total).toFixed(3)} TND HT) : aucun total ne se saisit.`);
      const { course, creee } = await this.courses.creer(id, existingCompanyId ?? null, PLAN);
      if (!creee) return dto(course, await this.demande(id), null, false);
      const ctx = this.contexte(d, snap, course, echecForce);
      await executerSaga(ctx);
      return dto(ctx.course, await this.demande(id), ctx.motDePasseGenere ?? null, true);
    });
  }

  relancer(id: number, echecForce?: number) {
    return refus(() => this.relancerInterne(id, echecForce));
  }

  private async relancerInterne(id: number, echecForce?: number) {
    const d = await this.demande(id);
    let c = await this.courses.derniere(id);
    if (!c) throw new EtapeRefusee(`La demande ${id} n’a pas de course de provisionnement : approuvez-la d’abord.`);
    if (c.statut === "Termine") return dto(c, d, null, false);
    if (c.statut === "EnCours" && !interrompue(c))
      throw new EtapeRefusee(`La course de la demande ${id} est en cours : attendez sa fin avant de relancer.`);
    if (c.statut !== "Echec" && c.statut !== "EnCours")
      throw new EtapeRefusee(`La course de la demande ${id} est à l’état ${c.statut} : elle ne se relance pas.`);
    if (!d.snapshot) throw new EtapeRefusee(`La demande ${id} n’a plus de snapshot.`);
    const snap = lireSnapshot(id, d.snapshot);
    const t = maintenant();
    // Compare-and-set: only one caller takes the run over.
    const { count } = c.statut === "Echec"
      ? await this.abonnement.provisioning.updateMany({ where: { id: c.id, statut: "Echec" }, data: { statut: "EnCours", fin: null, updatedAt: t } })
      : await this.abonnement.provisioning.updateMany({ where: { id: c.id, statut: "EnCours", updatedAt: c.updatedAt }, data: { updatedAt: t } });
    c = await this.courses.recharger(c.id);
    if (count !== 1) return dto(c, d, null, false);
    await this.abonnement.subscriptionRequest.update({ where: { id }, data: { status: "Provisioning", updatedAt: t } });
    const ctx = this.contexte(d, snap, c, echecForce);
    await executerSaga(ctx);
    return dto(ctx.course, await this.demande(id), ctx.motDePasseGenere ?? null, false);
  }

  async lire(id: number) {
    const d = await this.demande(id);
    const c = await this.courses.derniere(id);
    return c ? dto(c, d, null, false) : null;
  }

  /** New password for a super administrator the saga created; returned once, never stored nor logged. */
  regenererMotDePasse(id: number, auteur: string) {
    return refus(async () => {
      await this.demande(id);
      const c = await this.courses.derniere(id);
      if (!c || c.statut !== "Termine") throw new EtapeRefusee("Le mot de passe se régénère sur une course terminée seulement.");
      const r7 = c.etapes.find((e) => e.numero === 7 && e.statut === "Fait")?.resultat as { user_id?: string; cree_par_saga?: boolean } | undefined;
      if (r7?.cree_par_saga !== true || !r7.user_id)
        throw new EtapeRefusee("Le super administrateur de cette société n’a pas été créé par le provisionnement : son mot de passe n’est pas régénéré ici.");
      const [u] = await this.identite.$queryRawUnsafe<{ id: string; email: string; id_societe: number | null }[]>(
        `SELECT "Id"::text AS id, "Email" AS email, "IdSociete" AS id_societe FROM "AspNetUsers" WHERE "Id" = $1::uuid`, r7.user_id);
      if (!u || u.id_societe !== c.companyId) throw new EtapeRefusee("Le compte n’appartient plus à la société de la course.");
      const mdp = genererMotDePasse();
      await definirMotDePasse(this.identite, u.id, mdp);
      this.journal.warn(`Mot de passe régénéré : demande ${id}, compte ${u.id}, société ${c.companyId}, par ${auteur}.`);
      return { email: u.email, motDePasse: mdp };
    });
  }

  async demande(id: number): Promise<DemandeLue> {
    const d = await this.abonnement.subscriptionRequest.findUnique({
      where: { id }, select: { id: true, status: true, snapshot: true, prixTotal: true, buyerCompanyTitle: true, buyerEmail: true },
    });
    if (!d) throw new NotFoundException(`Demande ${id} introuvable.`);
    return { ...d, prixTotal: d.prixTotal == null ? null : Number(d.prixTotal) };
  }

  private contexte(d: DemandeLue, snapshot: Snapshot, course: CourseLue, echecForce?: number): Contexte {
    const force = echecForce ?? (Number(process.env.PROVISIONNEMENT_ECHEC_ETAPE) || undefined);
    return {
      abonnement: this.abonnement, identite: this.identite, structure: this.structure, courses: this.courses,
      journal: this.journal, demande: d, snapshot, course,
      echecForce: process.env.NODE_ENV === "production" ? undefined : force,
    };
  }
}

/** Business refusals → 400 (409 for a run in progress), with the French message. */
async function refus<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof EtapeRefusee)
      throw e.message.includes("est en cours") ? new ConflictException(e.message) : new BadRequestException(e.message);
    throw e;
  }
}
