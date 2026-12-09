import { BadRequestException, InternalServerErrorException } from "@nestjs/common";
import { CatalogueDroits, PackageCat } from "./catalogue-droits";

export interface FonctionResolue { function_id: number; module_id: number; source: string }
export interface ModuleChoisi { moduleId: number; functions?: number[] | null }
export interface Composition { forme: string; packageId?: number | null; modulesExclus?: number[] | null; modules?: ModuleChoisi[] | null }
export interface Resolution {
  forme: "package" | "selection"; package: PackageCat | null; modulesExclus: number[];
  fonctions: FonctionResolue[]; modulesRacines: number[]; slugs: number;
}

const refus = (m: string) => new BadRequestException(m);

/**
 * Turns a request composition into the entitled functions (port of the .NET EntitlementResolver, D-21):
 * package (minus excluded families) or selection, + Structure / Authentification, + obligatoire closure, then incompatible pairs.
 * A function belongs to every module it is linked to in modules_functions; module_id in the result = its first linked module in the family used.
 */
export function resoudre(cat: CatalogueDroits, d: Composition): Resolution {
  const forme = d.forme?.trim().toLowerCase();
  if (forme !== "package" && forme !== "selection") throw refus(`Forme de demande inconnue : « ${d.forme} ». Valeurs : package, selection.`);
  const structure = cat.racineParSlug("structure");
  const auth = cat.racineParSlug("authentification");
  if (structure == null || auth == null) throw new InternalServerErrorException("Catalogue incomplet : module « structure » ou « authentification » absent.");
  const obligatoires = [structure, auth];
  const tenus = new Map<number, FonctionResolue>();

  const ajouter = (fid: number, source: string, dans?: Set<number>) => {
    const f = cat.fonctions.get(fid);
    if (!f || tenus.has(fid)) return;
    const moduleId = f.modules.find((m) => !dans || dans.has(m)) ?? f.modules[0];
    tenus.set(fid, { function_id: fid, module_id: moduleId, source });
  };
  const ajouterFamille = (moduleId: number, source: string) => {
    const fam = cat.famille(moduleId);
    [...cat.fonctions.values()].filter((f) => f.modules.some((m) => fam.has(m))).sort((a, b) => a.id - b.id).forEach((f) => ajouter(f.id, source, fam));
  };
  const ajouterAvecParent = (fid: number, source: string, dans?: Set<number>) => {
    ajouter(fid, source, dans);
    const p = cat.fonctions.get(fid)?.parentId;
    if (p != null) ajouter(p, source, dans);
  };

  let pkg: PackageCat | null = null;
  let exclus: number[] = [];
  if (forme === "package") {
    pkg = d.packageId != null ? cat.packages.get(d.packageId) ?? null : null;
    if (!pkg) throw refus(`Package ${d.packageId ?? "(absent)"} introuvable.`);
    if (pkg.statut.toLowerCase() !== "active") throw refus(`Le package « ${pkg.titre} » est retiré (${pkg.statut}) : il ne se demande plus.`);
    exclus = [...new Set(d.modulesExclus ?? [])];
    for (const m of exclus) {
      if (!pkg.modules.includes(m)) throw refus(`Le module ${cat.titre(m)} (${m}) n'appartient pas au package « ${pkg.titre} » : il ne peut pas en être exclu.`);
      if (obligatoires.includes(cat.racine(m))) throw refus(`Le module ${cat.titre(m)} est toujours inclus : il ne peut pas être exclu.`);
    }
    pkg.modules.filter((m) => !exclus.includes(m)).forEach((m) => ajouterFamille(m, "package"));
  } else {
    const choix = d.modules ?? [];
    if (!choix.length) throw refus("Une sélection doit contenir au moins un module.");
    for (const c of choix) {
      const module = cat.modules.get(c.moduleId);
      if (!module) throw refus(`Module ${c.moduleId} introuvable.`);
      const racine = cat.racine(c.moduleId);
      if (cat.slugRacine(c.moduleId) === "production") throw refus(`Le module ${cat.titre(racine)} ne se vend que dans le package Gold : choisissez le package Gold.`);
      if (!obligatoires.includes(racine) && !cat.modules.get(racine)?.estVendable) throw refus(`Le module ${cat.titre(racine)} n'est pas vendable.`);
      if (!c.functions?.length) {
        ajouterFamille(c.moduleId, "choix");
        continue;
      }
      const fam = cat.famille(c.moduleId);
      for (const fid of new Set(c.functions)) {
        const f = cat.fonctions.get(fid);
        if (!f || !f.modules.some((m) => fam.has(m))) throw refus(`La fonction ${fid} n'appartient pas au module ${module.titre}.`);
        ajouterAvecParent(fid, "choix", fam);
      }
    }
  }
  obligatoires.forEach((m) => ajouterFamille(m, "dependance"));
  fermer(cat, forme, tenus, exclus, ajouterFamille, ajouterAvecParent);
  incompatibles(cat, tenus);

  const slugs = new Set<string>();
  for (const id of tenus.keys()) (cat.slugsParFonction.get(id) ?? []).forEach((s) => slugs.add(s));
  const fonctions = [...tenus.values()];
  return {
    forme, package: pkg, modulesExclus: exclus, fonctions, slugs: slugs.size,
    modulesRacines: [...new Set(fonctions.map((f) => cat.racine(f.module_id)))].sort((a, b) => a - b),
  };
}

/** Modules held: every module of every held function, and their roots (dependencies are declared on roots). */
export function modulesTenus(cat: CatalogueDroits, tenus: Map<number, FonctionResolue>): Set<number> {
  const s = new Set<number>();
  for (const id of tenus.keys()) for (const m of cat.fonctions.get(id)?.modules ?? []) { s.add(m); s.add(cat.racine(m)); }
  return s;
}

function fermer(cat: CatalogueDroits, forme: string, tenus: Map<number, FonctionResolue>, exclus: number[],
  ajouterFamille: (m: number, s: string) => void, ajouterAvecParent: (f: number, s: string) => void) {
  const exclusRacines = new Set(exclus.map((m) => cat.racine(m)));
  const controler = (cible: number, par: string) => {
    const r = cat.racine(cible);
    if (exclusRacines.has(r)) throw refus(`Le module ${cat.titre(r)} est exclu mais requis par ${par} : retirez l'exclusion ou excluez aussi ${par}.`);
    if (forme === "selection" && cat.slugRacine(cible) === "production") throw refus(`${par} requiert ${cat.titre(r)}, vendu seulement dans le package Gold.`);
  };
  for (let change = true; change;) {
    change = false;
    let tenusM = modulesTenus(cat, tenus);
    for (const d of cat.depModules.filter((x) => x.type === "obligatoire")) {
      if (!tenusM.has(d.de) || tenusM.has(d.vers)) continue;
      controler(d.vers, cat.titre(d.de));
      const avant = tenus.size;
      ajouterFamille(d.vers, "dependance");
      if (tenus.size !== avant) { change = true; tenusM = modulesTenus(cat, tenus); }
    }
    for (const d of cat.depFonctions.filter((x) => x.type === "obligatoire" && tenus.has(x.de))) {
      if (tenus.has(d.vers)) continue;
      controler(cat.fonctions.get(d.vers)!.modules[0], `la fonction ${d.de} (${cat.titre(tenus.get(d.de)!.module_id)})`);
      ajouterAvecParent(d.vers, "dependance");
      change = true;
    }
  }
}

function incompatibles(cat: CatalogueDroits, tenus: Map<number, FonctionResolue>) {
  const tm = modulesTenus(cat, tenus);
  for (const d of cat.depModules.filter((x) => x.type === "incompatible"))
    if (tm.has(d.de) && tm.has(d.vers)) throw refus(`Les modules ${cat.titre(d.de)} et ${cat.titre(d.vers)} sont incompatibles.`);
  for (const d of cat.depFonctions.filter((x) => x.type === "incompatible"))
    if (tenus.has(d.de) && tenus.has(d.vers))
      throw refus(`Les fonctions ${d.de} (${cat.titre(tenus.get(d.de)!.module_id)}) et ${d.vers} (${cat.titre(tenus.get(d.vers)!.module_id)}) sont incompatibles.`);
}
