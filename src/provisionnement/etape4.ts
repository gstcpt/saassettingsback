import { companyId, Etape, EtapeRefusee, maintenant, signalerVie, ts } from "./contexte";
import {
  carteP, CLES_PSEUDO, clesValeurs, colonne, colonnes, colonnesCle, COLONNES_CREATEUR, COLONNES_DATE,
  hashLigne, inserer, modeles, Q, resoudre, TABLES, type Colonnes, type Spec, type Tx, type Valeurs,
} from "./referentiels-sql";

/** Step 4: seeds the company's Structure reference data from the catalogue templates, with provenance. */
export const etapeReferentiels: Etape = {
  numero: 4,
  nom: "Référentiels",
  async executer(ctx) {
    const cid = companyId(ctx);
    const { referentiels, elements } = await modeles(ctx, new Set(ctx.snapshot.resolu.modules));
    const cleParElement = new Map(elements.map((e) => [e.id, e.cle]));
    const lot = maintenant();
    return ctx.structure.$transaction(async (tx: Tx) => {
      const cols = await colonnes(tx, TABLES.map((t) => t.table));
      const reels = resoudre(cols, TABLES.map((t) => t.table)
        .filter((t) => t === "Souche" || t === "DoccurentPiece" || referentiels.some((r) => r.tableCible === t)));
      const compte = new Map<string, number>();
      for (const t of reels.values()) {
        const [c] = await tx.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM public.${Q(t.table)} WHERE ${Q(t.societe)} = $1`, cid);
        compte.set(t.table, Number(c.n));
      }
      const paireVide = compte.get("Souche") === 0 && compte.get("DoccurentPiece") === 0;
      const bilan: unknown[] = [];
      const pieceSouche = new Map<number, number | null>();
      let total = 0;
      for (const t0 of TABLES) {
        const r = referentiels.find((x) => x.tableCible === t0.table);
        if (!r) continue;
        const t = reels.get(t0.table)!;
        const cs = cols.get(t.table)!;
        const mes = elements.filter((e) => e.referentielId === r.id);
        await signalerVie(ctx);
        const dejaFait = t.table === "Souche" || t.table === "DoccurentPiece" ? !paireVide : (compte.get(t.table) ?? 0) > 0;
        if (dejaFait) {
          bilan.push({ table: t.table, attendus: mes.length, deja_fait: true, lignes_existantes: compte.get(t.table) });
          continue;
        }
        let parents: Map<string, number> | null = null;
        if (t.parent) {
          const rp = referentiels.find((x) => x.tableCible === t.parent);
          const sp = reels.get(t.parent);
          if (!rp || !sp) {
            bilan.push({ table: t.table, attendus: mes.length, inseres: 0, sans_parent: mes.length, parent_absent: t.parent });
            continue;
          }
          parents = await carteP(tx, sp, colonnesCle(cols.get(sp.table)!, sp.table, rp.cleNaturelle), cid);
        }
        const sCat = reels.get("Categories");
        const categories = t.table === "taxe_processus" && sCat
          ? await carteP(tx, sCat, colonnesCle(cols.get("Categories")!, "Categories", ["domaine", "intitule"]), cid) : null;
        const sTaxe = reels.get("taxe");
        const taxes = t.table === "taxe_processus_ligne" && sTaxe
          ? await carteP(tx, sTaxe, colonnesCle(cols.get("taxe")!, "taxe", ["TaCode"]), cid) : null;
        if (t.table === "Souche" && !cs.get(t.id)) await tx.$executeRawUnsafe(`LOCK TABLE public."Souche" IN SHARE ROW EXCLUSIVE MODE`);
        let inseres = 0;
        let sansParent = 0;
        for (const e of mes) {
          const valeurs = e.valeurs as Valeurs | null;
          if (!valeurs || typeof valeurs !== "object" || Array.isArray(valeurs))
            throw new EtapeRefusee(`Élément de référentiel ${e.id} : valeurs illisibles.`);
          let idPere: number | null = null;
          if (t.parent) {
            const clePere = e.parentId != null ? cleParElement.get(e.parentId) : undefined;
            const ip = clePere != null ? parents!.get(clePere) : undefined;
            if (ip == null) { sansParent++; continue; }
            idPere = ip;
          }
          const ligne = await preparerLigne(tx, reels, cols, t, valeurs, cid, idPere, categories, taxes, pieceSouche, lot);
          const rowId = await inserer(tx, t, cs, ligne);
          const hash = await hashLigne(tx, t, rowId, cid, clesValeurs(t, cs, valeurs));
          await tx.$executeRawUnsafe(
            `INSERT INTO referentiel_provenance (table_name, row_id, company_id, referentiel_element_id, catalogue_version, hash, source, lot, created_at, is_deleted)
             VALUES ($1, $2, $3, $4, $5, $6, 'catalogue', $7::timestamp, $7::timestamp, false)`,
            t.table, rowId, cid, e.id, e.version, hash, ts(lot));
          inseres++;
        }
        total += inseres;
        bilan.push({ table: t.table, attendus: mes.length, inseres, sans_parent: sansParent });
      }
      return { lignes: total, provenance: total, tables: bilan };
    }, { timeout: 600_000, maxWait: 30_000 });
  },
};

/** Row to insert: element values (minus pseudo keys), company, parent FK, mapped ids, creator and date. */
export async function preparerLigne(tx: Tx, reels: Map<string, Spec>, cols: Map<string, Colonnes>, t: Spec, valeurs: Valeurs,
  cid: number, idPere: number | null, categories: Map<string, number> | null, taxes: Map<string, number> | null,
  pieceSouche: Map<number, number | null>, lot: Date): Promise<Valeurs> {
  const cs = cols.get(t.table)!;
  const ligne: Valeurs = {};
  for (const [k, v] of Object.entries(valeurs)) if (!CLES_PSEUDO.includes(k)) ligne[k] = v;
  ligne[t.societe] = cid;
  if (t.parent && idPere != null) {
    ligne[t.colonneParent!] = idPere;
    if (t.table === "StatutDocument") {
      const sp = reels.get("DoccurentPiece")!;
      if (!pieceSouche.has(idPere)) {
        const col = colonne(cols.get(sp.table)!, sp.table, "IdSouche");
        const [r] = await tx.$queryRawUnsafe<{ s: bigint | null }[]>(
          `SELECT ${Q(col)}::bigint AS s FROM public.${Q(sp.table)} WHERE ${Q(sp.id)} = $1 AND ${Q(sp.societe)} = $2`, idPere, cid);
        pieceSouche.set(idPere, r?.s != null ? Number(r.s) : null);
      }
      ligne[colonne(cs, t.table, "IdSouche")] = pieceSouche.get(idPere) ?? null;
    }
  }
  const texte = (v: unknown) => (typeof v === "string" ? v : null);
  if (categories) ligne[colonne(cs, t.table, "id_categorie")] = categories.get(texte(valeurs.categorie_cle) ?? "\u0000") ?? null;
  if (taxes) ligne[colonne(cs, t.table, "id_taxe_defaut")] = taxes.get(texte(valeurs.taxe_cle) ?? "\u0000") ?? null;
  for (const c of COLONNES_CREATEUR.filter((c) => cs.has(c))) ligne[c] = "SAGA";
  for (const c of COLONNES_DATE.filter((c) => cs.has(c))) ligne[c] = ts(lot).slice(0, 19);
  return ligne;
}
