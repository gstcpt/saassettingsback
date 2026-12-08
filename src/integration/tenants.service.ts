import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { StructurePrisma, SubscriptionPrisma } from "../prisma/prisma.services";
import { Page, RequeteListe } from "../commun/requete-liste";
import { IdentiteService } from "./identite.service";

/**
 * A tenant is a company of the Structure database. Its subscriptions live in Subscription
 * (subscriptions.company_id) and its users in Identitydb (AspNetUsers.IdSociete).
 */
@Injectable()
export class TenantsService {
  constructor(
    private readonly structure: StructurePrisma,
    private readonly sub: SubscriptionPrisma,
    private readonly identite: IdentiteService,
  ) {}

  async lister(r: RequeteListe) {
    const page = r.page ?? 1;
    const taille = r.taille ?? 50;
    const where = {
      ...(r.supprimes ? {} : { OR: [{ isDeleted: false }, { isDeleted: null }] }),
      ...(r.q ? { raisonSocial: { contains: r.q, mode: "insensitive" as const } } : {}),
    };
    const [societes, total] = await Promise.all([
      this.structure.company.findMany({ where, orderBy: { raisonSocial: "asc" }, skip: (page - 1) * taille, take: taille }),
      this.structure.company.count({ where }),
    ]);
    const ids = societes.map((s) => s.id);
    const [abos, comptes, statuts] = await Promise.all([
      this.sub.subscription.findMany({
        where: { companyId: { in: ids }, OR: [{ isDeleted: false }, { isDeleted: null }] },
        orderBy: { endAt: "desc" },
        select: { id: true, companyId: true, packTitle: true, startAt: true, endAt: true },
      }),
      this.identite.compteParSociete(),
      this.statuts(ids),
    ]);
    const maintenant = Date.now();
    const elements = societes.map((s) => {
      const siens = abos.filter((a) => a.companyId === s.id);
      const actif = siens.find((a) => a.startAt.getTime() <= maintenant && a.endAt.getTime() >= maintenant);
      return {
        ...s,
        abonnements: siens.length,
        abonnementActif: actif ?? null,
        utilisateurs: comptes.get(s.id) ?? 0,
        statut: statuts.get(s.id) ?? null,
      };
    });
    return { elements, total, page, taille } satisfies Page<unknown>;
  }

  /** companies.statue (Postgres enum companies_statues, not mapped in Prisma). */
  private async statuts(ids: number[]) {
    if (!ids.length) return new Map<number, string>();
    const rows = await this.structure.$queryRawUnsafe<{ id: number; statut: string | null }[]>(
      `SELECT id, statue::text AS statut FROM companies WHERE id = ANY($1::int[])`, ids);
    return new Map(rows.map((r) => [r.id, r.statut ?? "Active"]));
  }

  /** Active ↔ Inactive (or Blocked). The ERP reads this status at login. */
  async changerStatut(id: number, statut: string, par: string) {
    if (!["Active", "Inactive", "Blocked"].includes(statut)) throw new BadRequestException("Statut inconnu : Active, Inactive ou Blocked.");
    const n = await this.structure.$executeRawUnsafe(
      `UPDATE companies SET statue = $1::companies_statues, is_updated = true, updated_at = (now() AT TIME ZONE 'utc'), updated_by = $2::uuid
        WHERE id = $3 AND is_deleted IS NOT TRUE`, statut, par, id);
    if (n !== 1) throw new NotFoundException("Société introuvable.");
    return { id, statut };
  }

  async lire(id: number) {
    const societe = await this.structure.company.findUnique({ where: { id } });
    if (!societe) throw new NotFoundException("Société introuvable.");
    const [filiales, abonnements, provisionnements, synchronisations] = await Promise.all([
      this.structure.company.findMany({ where: { parentId: id }, orderBy: { raisonSocial: "asc" } }),
      this.sub.subscription.findMany({ where: { companyId: id }, orderBy: { endAt: "desc" } }),
      this.sub.provisioning.findMany({ where: { companyId: id }, orderBy: { id: "desc" }, take: 20 }),
      this.sub.synchronisation.findMany({ where: { companyId: id }, orderBy: { id: "desc" }, take: 20 }),
    ]);
    return { societe, filiales, abonnements, provisionnements, synchronisations };
  }
}
