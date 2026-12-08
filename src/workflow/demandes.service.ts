import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { traduire } from "../commun/erreurs";
import { SubscriptionPrisma } from "../prisma/prisma.services";
import { ModifierDemande, RequeteDemandes, Statut, STATUTS } from "./demandes.dto";

/** Subscription requests: review, edit while Pending, approve / reject (the only manual transitions). */
@Injectable()
export class DemandesService {
  constructor(private readonly db: SubscriptionPrisma) {}

  async lister(r: RequeteDemandes) {
    const page = r.page ?? 1;
    const taille = r.taille ?? 50;
    const mode = "insensitive" as const;
    const where = {
      ...(r.supprimes ? {} : { OR: [{ isDeleted: false }, { isDeleted: null }] }),
      ...(r.statut ? { status: r.statut } : r.statuts ? { status: { in: r.statuts.split(",") as Statut[] } } : {}),
      ...(r.q ? { AND: [{ OR: [{ buyerCompanyTitle: { contains: r.q, mode } }, { buyerEmail: { contains: r.q, mode } }] }] } : {}),
    };
    const [elements, total] = await Promise.all([
      this.db.subscriptionRequest.findMany({ where, orderBy: { requestAt: "desc" }, skip: (page - 1) * taille, take: taille }),
      this.db.subscriptionRequest.count({ where }),
    ]);
    return { elements, total, page, taille };
  }

  async statistiques() {
    const g = await this.db.subscriptionRequest.groupBy({ by: ["status"], _count: { _all: true }, where: { OR: [{ isDeleted: false }, { isDeleted: null }] } });
    return Object.fromEntries(STATUTS.map((s) => [s, g.find((x) => x.status === s)?._count._all ?? 0]));
  }

  async lire(id: number) {
    const demande = await this.db.subscriptionRequest.findUnique({ where: { id } });
    if (!demande) throw new NotFoundException("Demande introuvable.");
    const [pack, abonnements, provisionnements] = await Promise.all([
      demande.packId ? this.db.pack.findUnique({ where: { id: demande.packId } }) : null,
      this.db.subscription.findMany({ where: { subscriptionRequestId: id }, omit: { secretKey: true, companyDbUrl: true } }),
      this.db.provisioning.findMany({ where: { subscriptionRequestId: id }, orderBy: { id: "desc" }, include: { etapes: { orderBy: { numero: "asc" } } } }),
    ]);
    return { demande, pack, abonnements, provisionnements };
  }

  async modifier(id: number, dto: ModifierDemande, par: string) {
    await this.exiger(id, "Pending", "Seule une demande en attente (Pending) est modifiable.");
    return this.db.subscriptionRequest
      .update({ where: { id }, data: { ...dto, updatedAt: new Date(), updatedBy: par, isUpdated: true } })
      .catch(traduire);
  }

  /** Status change only. The request snapshot is left untouched (the provisioning saga reads it). */
  async decider(id: number, statut: Extract<Statut, "Approved" | "Rejected">, par: string) {
    await this.exiger(id, "Pending", "Seule une demande en attente (Pending) peut être approuvée ou rejetée.");
    const n = await this.db.subscriptionRequest.updateMany({
      where: { id, status: "Pending" },
      data: { status: statut, updatedAt: new Date(), updatedBy: par, isUpdated: true },
    });
    if (n.count !== 1) throw new ConflictException("La demande a changé entre-temps ; rechargez-la.");
    return this.lire(id);
  }

  private async exiger(id: number, statut: Statut, message: string) {
    const d = await this.db.subscriptionRequest.findUnique({ where: { id } });
    if (!d || d.isDeleted) throw new NotFoundException("Demande introuvable.");
    if (d.status !== statut) throw new ConflictException(message);
    return d;
  }
}
