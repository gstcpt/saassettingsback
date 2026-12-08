import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Delegue, OptionsCrud, traduire } from "./erreurs";
import { Page, RequeteListe } from "./requete-liste";

/** Generic CRUD over one Prisma delegate. Audit fields use the Prisma field names (camelCase). */
export class Crud<T = Record<string, unknown>> {
  constructor(
    private readonly delegue: Delegue,
    private readonly o: OptionsCrud,
  ) {}

  private get logique() {
    return !!(this.o.audit || this.o.suppressionLogique);
  }

  private filtre(q?: string, supprimes = false, extra: Record<string, unknown> = {}) {
    const where: Record<string, unknown> = { ...extra };
    if (this.logique && !supprimes) where.isDeleted = false;
    if (q && this.o.recherche?.length) where.OR = this.o.recherche.map((c) => ({ [c]: { contains: q, mode: "insensitive" } }));
    return where;
  }

  private get inclusion() {
    const omit = this.o.omettre?.length ? { omit: Object.fromEntries(this.o.omettre.map((c) => [c, true])) } : {};
    return { ...(this.o.inclure ? { include: this.o.inclure } : {}), ...omit };
  }

  async lister(r: RequeteListe, extra: Record<string, unknown> = {}): Promise<Page<T>> {
    const page = r.page ?? 1;
    const taille = r.taille ?? 50;
    const where = this.filtre(r.q, r.supprimes, extra);
    const orderBy = this.o.tri ?? { [this.o.cle]: "asc" };
    const [elements, total] = await Promise.all([
      this.delegue.findMany({ where, orderBy, skip: (page - 1) * taille, take: taille, ...this.inclusion }),
      this.delegue.count({ where }),
    ]);
    return { elements: elements as T[], total, page, taille };
  }

  async tous(extra: Record<string, unknown> = {}): Promise<T[]> {
    const orderBy = this.o.tri ?? { [this.o.cle]: "asc" };
    return (await this.delegue.findMany({ where: this.filtre(undefined, false, extra), orderBy, ...this.inclusion })) as T[];
  }

  async lire(id: number): Promise<T> {
    const r = await this.delegue.findFirst({ where: { [this.o.cle]: id }, ...this.inclusion });
    if (!r) throw new NotFoundException("Élément introuvable.");
    return r as T;
  }

  async creer(data: Record<string, unknown>, par: string /* user uuid */): Promise<T> {
    const d = { ...data };
    if (this.o.audit) Object.assign(d, { createdAt: new Date(), createdBy: par, isDeleted: false });
    return (await this.delegue.create({ data: d, ...this.inclusion }).catch(traduire)) as T;
  }

  async modifier(id: number, data: Record<string, unknown>, par: string): Promise<T> {
    await this.lire(id);
    const d = { ...data };
    if (this.o.audit) Object.assign(d, { updatedAt: new Date(), updatedBy: par, isUpdated: true });
    return (await this.delegue.update({ where: { [this.o.cle]: id }, data: d, ...this.inclusion }).catch(traduire)) as T;
  }

  async supprimer(id: number, par: string): Promise<void> {
    await this.lire(id);
    const where = { [this.o.cle]: id };
    if (this.o.audit) {
      await this.delegue.update({ where, data: { isDeleted: true, deletedAt: new Date(), deletedBy: par } }).catch(traduire);
    } else if (this.o.suppressionLogique) {
      await this.delegue.update({ where, data: { isDeleted: true } }).catch(traduire);
    } else {
      await this.delegue.delete({ where }).catch(traduire);
    }
  }

  async restaurer(id: number, par: string): Promise<T> {
    if (!this.logique) throw new BadRequestException("Cette entité ne se restaure pas.");
    const d: Record<string, unknown> = { isDeleted: false };
    if (this.o.audit) Object.assign(d, { deletedAt: null, deletedBy: null, updatedAt: new Date(), updatedBy: par });
    return (await this.delegue.update({ where: { [this.o.cle]: id }, data: d, ...this.inclusion }).catch(traduire)) as T;
  }
}
