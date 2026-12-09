import { BadRequestException, HttpException, Injectable, Logger } from "@nestjs/common";
import { IdentityPrisma, StructurePrisma, SubscriptionPrisma } from "../../prisma/prisma.services";
import { ProvisionnementService } from "../../provisionnement/provisionnement.service";
import { CompositionService } from "./composition.service";

/** Proposed super-admin e-mail: sa@<company name without accents or symbols>.tn. */
export function courrielPropose(raison: string | null, id: number): string {
  const nom = (raison ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `sa@${nom || `societe${id}`}.tn`;
}

const vivant = { OR: [{ isDeleted: false }, { isDeleted: null }] };

/** Companies of Structure that have no subscription, and their bulk subscription (port of SocietesSansAbonnementFeatures). */
@Injectable()
export class SocietesExistantesService {
  private readonly log = new Logger("SocietesExistantes");

  constructor(
    private readonly abonnement: SubscriptionPrisma,
    private readonly structure: StructurePrisma,
    private readonly identite: IdentityPrisma,
    private readonly composition: CompositionService,
    private readonly prov: ProvisionnementService,
  ) {}

  async lister() {
    const abonnees = (await this.abonnement.subscription.findMany({ where: vivant, select: { companyId: true }, distinct: ["companyId"] }))
      .map((s) => s.companyId);
    const societes = await this.structure.company.findMany({
      where: { id: { notIn: abonnees }, ...vivant }, orderBy: { id: "asc" }, select: { id: true, raisonSocial: true, createdAt: true },
    });
    if (!societes.length) return [];
    const ids = societes.map((s) => s.id);
    const nb = await this.identite.$queryRawUnsafe<{ id: number; n: bigint }[]>(
      `SELECT "IdSociete" AS id, count(*) AS n FROM "AspNetUsers" WHERE "IdSociete" = ANY($1::int[]) GROUP BY "IdSociete"`, ids);
    const sa = await this.identite.$queryRawUnsafe<{ id: number; email: string | null }[]>(
      `SELECT DISTINCT ON (u."IdSociete") u."IdSociete" AS id, u."Email" AS email
       FROM "AspNetUsers" u JOIN "AspNetUserRoles" ur ON ur."UserId" = u."Id" JOIN "AspNetRoles" r ON r."Id" = ur."RoleId"
       WHERE u."IdSociete" = ANY($1::int[]) AND r."IdSociete" = u."IdSociete" AND r."NormalizedName" = 'SUPERADMIN'
       ORDER BY u."IdSociete", u."CreatedAtUtc"`, ids);
    return societes.map((s) => ({
      companyId: s.id, raisonSociale: s.raisonSocial, creeLe: s.createdAt,
      nombreUtilisateurs: Number(nb.find((x) => x.id === s.id)?.n ?? 0),
      superAdminEmail: sa.find((x) => x.id === s.id)?.email ?? null,
      courrielPropose: courrielPropose(s.raisonSocial, s.id),
    }));
  }

  /** One request + approval (saga with existingCompanyId) per company; a failure on one does not stop the others. */
  async abonner(societes: { companyId: number; adminEmail?: string }[], packageId: number | undefined, exclus: number[] | undefined,
    duree: string | undefined, par: string) {
    if (!societes.length) throw new BadRequestException("Aucune société à abonner.");
    if (duree?.trim().toLowerCase() === "vie")
      throw new BadRequestException("« À vie » est sur devis : abonnez cette société par une demande approuvée avec son total.");
    let pid = packageId;
    let ex = exclus;
    if (pid == null) {
      pid = (await this.abonnement.package.findFirst({ where: { slug: { equals: "gold", mode: "insensitive" }, statut: "Active", ...vivant },
        orderBy: { id: "asc" }, select: { id: true } }))?.id;
      if (pid == null) throw new BadRequestException("Package Gold introuvable : indiquez un package.");
      if (ex == null) {
        const a = await this.abonnement.module.findFirst({ where: { parentId: null, slug: { equals: "abonnement", mode: "insensitive" }, ...vivant },
          orderBy: { id: "asc" }, select: { id: true } });
        ex = a ? [a.id] : [];
      }
    }
    const resultats = [];
    for (const c of [...new Map(societes.map((s) => [s.companyId, s])).values()]) resultats.push(await this.une(c, pid, ex ?? [], duree, par));
    return resultats;
  }

  private async une(cible: { companyId: number; adminEmail?: string }, packageId: number, exclus: number[], duree: string | undefined, par: string) {
    const soc = await this.structure.company.findFirst({ where: { id: cible.companyId, ...vivant }, select: { id: true, raisonSocial: true } });
    const base = { companyId: cible.companyId, raisonSociale: soc?.raisonSocial ?? "", reussi: false, subscriptionId: null as number | null,
      motDePasse: null as string | null, superAdminExistant: false, requestId: null as number | null, statutProvisionnement: null as string | null };
    if (!soc) return { ...base, erreur: "Société introuvable (ou supprimée) dans Structure.", superAdminEmail: null };
    if (await this.abonnement.subscription.count({ where: { companyId: soc.id } }))
      return { ...base, erreur: "La société a déjà un abonnement.", superAdminEmail: null };
    const courriel = cible.adminEmail?.trim().toLowerCase() || courrielPropose(soc.raisonSocial, soc.id);
    let demandeId: number | null = null;
    try {
      const d = await this.composition.creer({ forme: "package", packageId, modulesExclus: exclus, duree,
        buyerCompanyTitle: soc.raisonSocial, buyerEmail: courriel, buyerPhone: "" }, par);
      demandeId = d.id;
      const lu = await this.abonnement.subscriptionRequest.findUnique({ where: { id: d.id }, select: { snapshot: true } });
      const prix = (lu?.snapshot as { prix?: { regle?: string; total?: number | null; annees?: number | null; prix_annuel?: number; fonctions_sans_prix?: number } } | null)?.prix;
      if (!prix) throw new BadRequestException("Snapshot de la demande absent après sa création.");
      let total: number | undefined;
      if (prix.regle === "sur_devis" || prix.total == null) {
        const annuel = prix.prix_annuel ?? 0;
        if (prix.annees == null || !(annuel > 0))
          throw new BadRequestException(`Prix non calculable pour cette composition (prix annuel ${annuel.toFixed(3)} TND HT, `
            + `${prix.fonctions_sans_prix ?? 0} fonction(s) sans prix au catalogue) : tarifez le catalogue ou passez par une demande sur devis.`);
        total = Math.round(annuel * prix.annees * 1000) / 1000;
      }
      const c = await this.prov.approuver(d.id, total, soc.id);
      const reussi = c.statut === "Termine";
      return { ...base, reussi, erreur: reussi ? null : c.etapes.find((e) => e.statut === "Echec")?.erreur ?? `Course à l'état ${c.statut}.`,
        subscriptionId: c.subscriptionId, superAdminEmail: c.superAdminEmail ?? courriel, motDePasse: c.motDePasse,
        superAdminExistant: c.superAdminExistant, requestId: d.id, statutProvisionnement: c.statut };
    } catch (e) {
      const message = e instanceof HttpException ? e.message : "Erreur technique (détail dans le journal du serveur).";
      if (!(e instanceof HttpException)) this.log.error(`Abonnement de la société existante ${soc.id} en échec`, (e as Error)?.stack);
      if (demandeId != null) await this.retirer(demandeId);
      return { ...base, erreur: message, superAdminEmail: courriel, requestId: demandeId };
    }
  }

  /** A request left Pending without any run is removed (best effort), as the .NET code did. */
  private async retirer(id: number) {
    try {
      const d = await this.abonnement.subscriptionRequest.findUnique({ where: { id }, select: { status: true } });
      if (d?.status === "Pending" && !(await this.abonnement.provisioning.count({ where: { subscriptionRequestId: id } })))
        await this.abonnement.subscriptionRequest.delete({ where: { id } });
    } catch {
      /* the Pending request stays visible and can be rejected by hand */
    }
  }
}
