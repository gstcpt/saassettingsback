import { Injectable, NotFoundException } from "@nestjs/common";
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
    const [abos, comptes] = await Promise.all([
      this.sub.subscription.findMany({
        where: { companyId: { in: ids }, OR: [{ isDeleted: false }, { isDeleted: null }] },
        orderBy: { endAt: "desc" },
        select: { id: true, companyId: true, packTitle: true, startAt: true, endAt: true },
      }),
      this.identite.compteParSociete(),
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
      };
    });
    return { elements, total, page, taille } satisfies Page<unknown>;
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
