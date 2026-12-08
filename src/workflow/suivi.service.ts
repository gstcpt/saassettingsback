import { Injectable, NotFoundException } from "@nestjs/common";
import { SubscriptionPrisma } from "../prisma/prisma.services";
import { RequeteSuivi } from "./suivi.dto";

/** Read side of the provisioning saga and of the ROOT synchronisations. */
@Injectable()
export class SuiviService {
  constructor(private readonly db: SubscriptionPrisma) {}

  private where(r: RequeteSuivi) {
    return {
      ...(r.supprimes ? {} : { OR: [{ isDeleted: false }, { isDeleted: null }] }),
      ...(r.statut ? { statut: r.statut } : {}),
      ...(r.companyId ? { companyId: r.companyId } : {}),
    };
  }

  async provisionnements(r: RequeteSuivi) {
    const page = r.page ?? 1;
    const taille = r.taille ?? 50;
    const where = this.where(r);
    const [elements, total] = await Promise.all([
      this.db.provisioning.findMany({ where, orderBy: { id: "desc" }, skip: (page - 1) * taille, take: taille }),
      this.db.provisioning.count({ where }),
    ]);
    return { elements, total, page, taille };
  }

  async provisionnement(id: number) {
    const p = await this.db.provisioning.findUnique({ where: { id }, include: { etapes: { orderBy: { numero: "asc" } } } });
    if (!p) throw new NotFoundException("Provisionnement introuvable.");
    return p;
  }

  async synchronisations(r: RequeteSuivi) {
    const page = r.page ?? 1;
    const taille = r.taille ?? 50;
    const where = this.where(r);
    const [elements, total] = await Promise.all([
      this.db.synchronisation.findMany({ where, orderBy: { id: "desc" }, skip: (page - 1) * taille, take: taille }),
      this.db.synchronisation.count({ where }),
    ]);
    return { elements, total, page, taille };
  }

  async synchronisation(id: number) {
    const s = await this.db.synchronisation.findUnique({ where: { id } });
    if (!s) throw new NotFoundException("Synchronisation introuvable.");
    return s;
  }
}
