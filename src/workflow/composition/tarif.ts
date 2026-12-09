import { CatalogueDroits } from "./catalogue-droits";
import { Resolution } from "./resolveur";

export interface LignePrix { module_id: number; slug: string | null; titre: string; fonctions: number; prix_annuel: number; offert: boolean }
export interface Prix { lignes: LignePrix[]; prix_annuel: number; annees: number | null; total: number | null; regle: string; fonctions_sans_prix: number }

export const DUREES = ["3m", "6m", "1a", "2a", "3a", "vie"];
const ANNEES: Record<string, number> = { "3m": 0.25, "6m": 0.5, "1a": 1, "2a": 2, "3a": 3 };
/** Millime rounding, half away from zero. */
const arrondir = (v: number) => Math.sign(v) * Math.round(Math.abs(v) * 1000 + 1e-9) / 1000;

/**
 * Price of a resolved request (port of TarifAbonnement.Calculer): the package's fixed annual price when the package is taken whole,
 * else the sum of the functions' prices (Structure / Authentification free); total = annual × years; « sur devis » (total null)
 * for « vie » or when a paid function still has no price.
 */
export function calculer(cat: CatalogueDroits, res: Resolution, duree: string): Prix {
  const gratuits = new Set([cat.racineParSlug("structure"), cat.racineParSlug("authentification")]);
  const parRacine = new Map<number, number[]>();
  for (const f of res.fonctions) {
    const r = cat.racine(f.module_id);
    parRacine.set(r, [...(parRacine.get(r) ?? []), f.function_id]);
  }
  const lignes = [...parRacine.entries()].sort(([a], [b]) => a - b).map(([r, ids]) => {
    const offert = gratuits.has(r);
    const m = cat.modules.get(r);
    return { module_id: r, slug: m?.slug ?? null, titre: m?.titre ?? `module ${r}`, fonctions: ids.length,
      prix_annuel: offert ? 0 : arrondir(ids.reduce((s, id) => s + (cat.fonctions.get(id)?.prixAnnuel ?? 0), 0)), offert };
  });
  const sansPrix = res.fonctions.filter((f) => !gratuits.has(cat.racine(f.module_id)) && (cat.fonctions.get(f.function_id)?.prixAnnuel ?? 0) === 0).length;
  const prixPackage = res.forme === "package" && !!res.package && res.modulesExclus.length === 0
    && res.fonctions.every((f) => f.source === "package" || gratuits.has(cat.racine(f.module_id)));
  const annuel = prixPackage ? res.package!.prixAnnuel : arrondir(lignes.reduce((s, l) => s + l.prix_annuel, 0));
  const annees = ANNEES[duree] ?? null;
  const surDevis = annees == null || (!prixPackage && sansPrix > 0);
  return {
    lignes, prix_annuel: annuel, annees, total: !surDevis && annees != null ? arrondir(annuel * annees) : null,
    regle: surDevis ? "sur_devis" : prixPackage ? "package" : "somme_fonctions", fonctions_sans_prix: prixPackage ? 0 : sansPrix,
  };
}
