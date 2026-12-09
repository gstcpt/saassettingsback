import { EtapeRefusee, maintenant } from "../provisionnement/contexte";
import { preparerLigne } from "../provisionnement/etape4";
import {
  carteP, clesValeurs, colonnes as lireColonnes, colonnesCle, hashLigne, inserer, modeles, Q, resoudre, TABLES, type Tx, type Valeurs,
} from "../provisionnement/referentiels-sql";
import { action, ActionSync, AJOUT, CONSERVE, INFO, PERIMETRES } from "./actions";
import type { ContexteSync, PerimetreSync } from "./contexte-sync";
import { traiterProvenance, type Passe } from "./referentiels-provenance";
import { Annulation, cleAttendue, etatVide, insererProvenance, provenances as lireProvenances, type EtatTableReferentiel } from "./referentiels-outils";

/**
 * Perimeter `referentiels` (port of PerimetreReferentiels) over the 12 Structure tables of the templates of the modules held.
 * Provenance row → see traiterProvenance. No provenance: a company row with the element's natural key is the company's own →
 * conserve, never touched; none → ajout (inserted with step 4's code, provenance written). One Structure transaction; a dry run
 * (and the state read) rolls it back.
 */
export const perimetreReferentiels: PerimetreSync = {
  nom: PERIMETRES.referentiels,
  traiter: (ctx) => parcourir(ctx, null),
};

/** Read-only state of the 12 tables for the « État actuel » panel: the walk of a dry run, counted per table. */
export async function etatReferentiels(ctx: ContexteSync): Promise<EtatTableReferentiel[]> {
  if (ctx.appliquer) throw new EtapeRefusee("État des référentiels : contexte en écriture refusé.");
  const etat = new Map(TABLES.map((t) => [t.table, etatVide(t.table)]));
  await parcourir(ctx, etat);
  return TABLES.map((t) => {
    const e = etat.get(t.table)!;
    return { ...e, avecProvenance: e.intactes + e.modifiees };
  });
}

async function parcourir(ctx: ContexteSync, etat: Map<string, EtatTableReferentiel> | null): Promise<ActionSync[]> {
  const cid = ctx.companyId;
  const nom = PERIMETRES.referentiels;
  // Same template selection as saga step 4 (seme_a_l_approbation, held root modules), retired elements included.
  const { referentiels, elements } = await modeles(ctx, await ctx.racines(), true);
  const corps = async (tx: Tx) => {
    const actions: ActionSync[] = [];
    const provs = await lireProvenances(tx, cid);
    const lot = maintenant();
    const colonnes = await lireColonnes(tx, TABLES.map((t) => t.table));
    const utiles = [...new Set([
      ...referentiels.map((r) => r.tableCible),
      ...(referentiels.some((r) => r.tableCible.startsWith("taxe_processus")) ? ["Categories", "taxe"] : []),
      ...(referentiels.some((r) => r.tableCible === "StatutDocument") ? ["DoccurentPiece"] : []),
    ])];
    const reels = resoudre(colonnes, utiles);

    if (etat) {
      for (const t of resoudre(colonnes, TABLES.map((x) => x.table).filter((x) => colonnes.has(x))).values()) {
        const et = etat.get(t.table)!;
        et.presente = true;
        const [c] = await tx.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM public.${Q(t.table)} WHERE ${Q(t.societe)} = $1`, cid);
        et.lignes = Number(c.n);
      }
      const idsElements = new Set(elements.map((x) => x.id));
      for (const p of provs.values()) if (!idsElements.has(p.referentiel_element_id)) { const et = etat.get(p.table_name); if (et) et.horsModele++; }
    }

    // Natural key → row id, inside THIS company, per table (updated with the rows added in this pass).
    const cartes = new Map<string, Map<string, number>>();
    const carte = async (table: string, cle: string[]) => {
      if (!cartes.has(table)) cartes.set(table, await carteP(tx, reels.get(table)!, colonnesCle(colonnes.get(table)!, table, cle), cid));
      return cartes.get(table)!;
    };
    const cleNat = (table: string) => referentiels.find((r) => r.tableCible === table)?.cleNaturelle
      ?? (table === "Categories" ? ["domaine", "intitule"] : table === "taxe" ? ["TaCode"] : []);
    const idParElement = new Map<number, number>();
    const pieceSouche = new Map<number, number | null>();
    let fictif = 0;

    for (const t0 of TABLES) {
      const r = referentiels.find((x) => x.tableCible === t0.table);
      if (!r) continue;
      const t = reels.get(t0.table)!;
      const cols = colonnes.get(t.table)!;
      const carteT = await carte(t.table, r.cleNaturelle);
      const compte = etat?.get(t.table) ?? null;
      if (compte) compte.dansModele = true;
      if (ctx.appliquer && t.table === "Souche" && !cols.get(t.id)) await tx.$executeRawUnsafe(`LOCK TABLE public."Souche" IN SHARE ROW EXCLUSIVE MODE`);
      const passe: Passe = { tx, cid, appliquer: ctx.appliquer, t, cols, compte, lot, actions };

      for (const e of elements.filter((x) => x.referentielId === r.id)) {
        const cle = `element:${e.id}`;
        const valeurs = e.valeurs as Valeurs | null;
        if (!valeurs || typeof valeurs !== "object" || Array.isArray(valeurs)) throw new EtapeRefusee(`Élément de référentiel ${e.id} : valeurs illisibles.`);
        const cv = clesValeurs(t, cols, valeurs);
        if (compte) { if (e.retire) compte.elementsRetires++; else compte.elementsModele++; }
        const prov = provs.get(e.id);
        if (prov) {
          idParElement.set(e.id, prov.row_id);
          await traiterProvenance(passe, e, prov, valeurs, cv);
          continue;
        }
        if (e.retire) continue;
        let idPere: number | null = null;
        if (t.parent) {
          const ip = e.parentId != null ? idParElement.get(e.parentId) : undefined;
          if (ip == null) {
            actions.push(action(nom, t.table, cle, INFO, `Parent (${t.parent}) absent de la société : non ajouté.`));
            if (compte) compte.absentes++;
            continue;
          }
          idPere = ip;
        }
        const naturelle = cleAttendue(t, r.cleNaturelle, valeurs, idPere);
        const existant = carteT.get(naturelle);
        if (existant != null) {
          idParElement.set(e.id, existant);
          if (compte) compte.sansProvenance++;
          actions.push(action(nom, t.table, cle, CONSERVE, "Ligne de la société sans provenance : jamais touchée."));
          continue;
        }
        actions.push(action(nom, t.table, cle, AJOUT, naturelle));
        if (compte) compte.absentes++;
        let rowId: number;
        if (ctx.appliquer) {
          const categories = t.table === "taxe_processus" && reels.has("Categories") ? await carte("Categories", cleNat("Categories")) : null;
          const taxes = t.table === "taxe_processus_ligne" && reels.has("taxe") ? await carte("taxe", cleNat("taxe")) : null;
          const ligne = await preparerLigne(tx, reels, colonnes, t, valeurs, cid, idPere, categories, taxes, pieceSouche, lot);
          rowId = await inserer(tx, t, cols, ligne);
          await insererProvenance(tx, t.table, rowId, cid, e.id, e.version, await hashLigne(tx, t, rowId, cid, cv), lot);
        } else rowId = --fictif; // dry run: a placeholder id, so the children of a new parent show as added
        carteT.set(naturelle, rowId);
        idParElement.set(e.id, rowId);
      }
    }
    if (!ctx.appliquer) throw new Annulation(actions);
    return actions;
  };
  try {
    return await ctx.structure.$transaction(corps, { timeout: 600_000, maxWait: 30_000 });
  } catch (e) {
    if (e instanceof Annulation) return e.resultat as ActionSync[];
    throw e;
  }
}
