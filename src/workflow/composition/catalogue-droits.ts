import { SubscriptionPrisma } from "../../prisma/prisma.services";

/** Live catalogue read once per resolution. A function's modules = its live modules_functions links (user 2026-12-09). */
export interface ModuleCat { id: number; parentId: number | null; slug: string | null; titre: string; estVendable: boolean }
export interface FonctionCat { id: number; modules: number[]; parentId: number | null; prixAnnuel: number }
export interface PackageCat { id: number; slug: string; titre: string; prixAnnuel: number; duree: string; statut: string; modules: number[] }
export interface Dependance { de: number; vers: number; type: string }

export class CatalogueDroits {
  constructor(
    readonly modules: Map<number, ModuleCat>,
    readonly fonctions: Map<number, FonctionCat>,
    readonly packages: Map<number, PackageCat>,
    readonly depModules: Dependance[],
    readonly depFonctions: Dependance[],
    readonly slugsParFonction: Map<number, string[]>,
  ) {}

  /** Root module (top of parent_id). */
  racine(moduleId: number): number {
    let id = moduleId;
    for (let g = 0; g < 16; g++) {
      const p = this.modules.get(id)?.parentId;
      if (p == null || !this.modules.has(p)) break;
      id = p;
    }
    return id;
  }

  slugRacine(moduleId: number): string | null {
    return this.modules.get(this.racine(moduleId))?.slug?.trim().toLowerCase() ?? null;
  }

  racineParSlug(slug: string): number | null {
    const ids = [...this.modules.values()].filter((m) => m.parentId == null && m.slug?.trim().toLowerCase() === slug).map((m) => m.id);
    return ids.length ? Math.min(...ids) : null;
  }

  /** A module and its child modules. */
  famille(moduleId: number): Set<number> {
    return new Set([...this.modules.values()].filter((m) => m.id === moduleId || m.parentId === moduleId).map((m) => m.id));
  }

  titre(moduleId: number): string {
    return this.modules.get(moduleId)?.titre ?? `module ${moduleId}`;
  }

  static async charger(db: SubscriptionPrisma): Promise<CatalogueDroits> {
    const vivant = { OR: [{ isDeleted: false }, { isDeleted: null }] };
    const [mods, fns, liens, pkgs, dm, df, fp] = await Promise.all([
      db.module.findMany({ where: vivant, select: { id: true, parentId: true, slug: true, title: true, estVendable: true } }),
      db.fonction.findMany({ where: { ...vivant, code: { not: null } }, select: { id: true, parentId: true, prixAnnuel: true } }),
      db.moduleFonction.findMany({ where: vivant, select: { moduleId: true, functionId: true } }),
      db.package.findMany({ where: vivant, select: { id: true, slug: true, titre: true, prixAnnuel: true, duree: true, statut: true,
        modules: { where: { ...vivant, exclu: false }, select: { moduleId: true } } } }),
      db.moduleDependance.findMany({ where: vivant, select: { moduleId: true, dependDeModuleId: true, type: true } }),
      db.fonctionDependance.findMany({ where: { ...vivant, type: { in: ["obligatoire", "incompatible"] } },
        select: { functionId: true, dependDeFunctionId: true, type: true } }),
      db.fonctionPermission.findMany({ where: { ...vivant, permission: { ...vivant, apiMethod: { not: "ALL" } } },
        select: { functionId: true, permission: { select: { slug: true, apiMethod: true } } } }),
    ]);
    const modules = new Map(mods.map((m) => [m.id, { id: m.id, parentId: m.parentId, slug: m.slug, titre: m.title, estVendable: m.estVendable }]));
    const parFonction = new Map<number, number[]>();
    for (const l of liens) if (modules.has(l.moduleId)) parFonction.set(l.functionId, [...(parFonction.get(l.functionId) ?? []), l.moduleId]);
    const fonctions = new Map<number, FonctionCat>();
    for (const f of fns) {
      const m = parFonction.get(f.id);
      if (m?.length) fonctions.set(f.id, { id: f.id, parentId: f.parentId, prixAnnuel: Number(f.prixAnnuel), modules: [...new Set(m)].sort((a, b) => a - b) });
    }
    const packages = new Map(pkgs.map((p) => [p.id, { id: p.id, slug: p.slug, titre: p.titre, prixAnnuel: Number(p.prixAnnuel), duree: p.duree,
      statut: p.statut, modules: [...new Set(p.modules.map((x) => x.moduleId).filter((id) => modules.has(id)))] }]));
    const slugs = new Map<number, string[]>();
    for (const x of fp) if (x.permission?.apiMethod) slugs.set(x.functionId, [...new Set([...(slugs.get(x.functionId) ?? []), x.permission.slug])]);
    return new CatalogueDroits(modules, fonctions, packages,
      dm.filter((d) => modules.has(d.moduleId) && modules.has(d.dependDeModuleId)).map((d) => ({ de: d.moduleId, vers: d.dependDeModuleId, type: d.type })),
      df.filter((d) => fonctions.has(d.functionId) && fonctions.has(d.dependDeFunctionId)).map((d) => ({ de: d.functionId, vers: d.dependDeFunctionId, type: d.type })),
      slugs);
  }
}
