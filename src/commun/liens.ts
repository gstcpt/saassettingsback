import { traduire } from "./erreurs";

/** Minimal join-table delegate (Prisma model delegates satisfy it). */
export interface DelegueLien {
  findMany(args: any): Promise<unknown[]>;
  deleteMany(args: any): Promise<unknown>;
  createMany(args: any): Promise<unknown>;
  updateMany(args: any): Promise<unknown>;
}

export interface OptionsLien {
  /** Field holding the owner id (e.g. "moduleId"). */
  proprietaire: string;
  /** Field holding the linked id (e.g. "functionId"). */
  cible: string;
  /** Join rows are soft-deleted (isDeleted) instead of removed. */
  suppressionLogique?: boolean;
  /** Extra columns set on new rows (audit, defaults). */
  extra?: (par: string) => Record<string, unknown>;
}

/** Many-to-many link editor over a join table: read the linked ids, replace them as a set. */
export class Liens {
  constructor(
    private readonly d: DelegueLien,
    private readonly o: OptionsLien,
  ) {}

  private actifs(id: number) {
    return { [this.o.proprietaire]: id, ...(this.o.suppressionLogique ? { isDeleted: false } : {}) };
  }

  async lire(id: number): Promise<number[]> {
    const rows = (await this.d.findMany({ where: this.actifs(id), select: { [this.o.cible]: true } })) as Record<string, number>[];
    return [...new Set(rows.map((r) => r[this.o.cible]))].sort((a, b) => a - b);
  }

  async remplacer(id: number, ids: number[], par: string): Promise<number[]> {
    const voulus = new Set(ids);
    const actuels = new Set(await this.lire(id));
    const retirer = [...actuels].filter((x) => !voulus.has(x));
    const ajouter = [...voulus].filter((x) => !actuels.has(x));
    const whereRetrait = { [this.o.proprietaire]: id, [this.o.cible]: { in: retirer } };
    try {
      if (retirer.length) {
        if (this.o.suppressionLogique) await this.d.updateMany({ where: whereRetrait, data: { isDeleted: true } });
        else await this.d.deleteMany({ where: whereRetrait });
      }
      let aCreer = ajouter;
      if (ajouter.length && this.o.suppressionLogique) {
        const where = { [this.o.proprietaire]: id, [this.o.cible]: { in: ajouter }, isDeleted: true };
        const morts = (await this.d.findMany({ where, select: { [this.o.cible]: true } })) as Record<string, number>[];
        await this.d.updateMany({ where, data: { isDeleted: false } });
        const revivis = new Set(morts.map((r) => r[this.o.cible]));
        aCreer = ajouter.filter((x) => !revivis.has(x));
      }
      if (aCreer.length) {
        const extra = this.o.extra?.(par) ?? {};
        await this.d.createMany({ data: aCreer.map((x) => ({ [this.o.proprietaire]: id, [this.o.cible]: x, ...extra })) });
      }
    } catch (e) {
      traduire(e);
    }
    return this.lire(id);
  }
}
