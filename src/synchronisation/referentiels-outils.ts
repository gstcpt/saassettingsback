import { ts } from "../provisionnement/contexte";
import { colonne, CLES_PSEUDO, type Colonnes, type Spec, type Tx, type Valeurs } from "../provisionnement/referentiels-sql";

/** Inactivity column and its « inactive » value, per table (SAAS_DESIGN § 5: retire = mark, never delete). */
export const INACTIVITE: Record<string, { colonne: string; valeur: unknown }> = {
  Souche: { colonne: "Valide", valeur: 0 },
  DoccurentPiece: { colonne: "Visible", valeur: false },
  StatutDocument: { colonne: "Desactive", valeur: true },
  Unite: { colonne: "Actif", valeur: 0 },
  devise: { colonne: "Actif", valeur: 0 },
  taxe: { colonne: "Actif", valeur: 0 },
  compte_general: { colonne: "sommeil", valeur: true },
  taxe_processus: { colonne: "actif", valeur: false },
  taxe_processus_ligne: { colonne: "actif", valeur: false },
};

/** Text of a template value as PostgreSQL ::text writes it (natural keys: integers, text, booleans). */
export const texte = (v: unknown) => (v == null ? "" : typeof v === "string" ? v : JSON.stringify(v));

/** Natural key of an element inside the company: the parent FK column takes the resolved parent row id. */
export function cleAttendue(spec: Spec, cleNaturelle: string[], valeurs: Valeurs, idPere: number | null): string {
  const entrees = Object.entries(valeurs);
  return cleNaturelle
    .map((c) => spec.colonneParent != null && c.toLowerCase() === spec.colonneParent.toLowerCase()
      ? (idPere != null ? String(idPere) : "")
      : texte(entrees.find(([k]) => k.toLowerCase() === c.toLowerCase())?.[1]))
    .filter((s) => s.length > 0)
    .join("|");
}

/** Template value columns keyed by their REAL column name, minus pseudo keys, id, company and parent FK. */
export function valeursParColonne(spec: Spec, cols: Colonnes, valeurs: Valeurs): Valeurs {
  const res: Valeurs = {};
  for (const [k, v] of Object.entries(valeurs).filter(([k]) => !CLES_PSEUDO.includes(k)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const col = colonne(cols, spec.table, k);
    if (col === spec.id || col === spec.societe || col === spec.colonneParent || col in res) continue;
    res[col] = v;
  }
  return res;
}

export interface Provenance { id: number; table_name: string; row_id: number; referentiel_element_id: number; catalogue_version: number | null; hash: string | null }

/** Live provenance rows of the company, one per element (lowest id). */
export async function provenances(tx: Tx, cid: number): Promise<Map<number, Provenance>> {
  const rows = await tx.$queryRawUnsafe<(Omit<Provenance, "row_id"> & { row_id: bigint })[]>(
    `SELECT id, table_name, row_id, referentiel_element_id, catalogue_version, hash FROM referentiel_provenance
      WHERE company_id = $1 AND is_deleted IS NOT TRUE AND referentiel_element_id IS NOT NULL ORDER BY id`, cid);
  const res = new Map<number, Provenance>();
  for (const r of rows) if (!res.has(r.referentiel_element_id)) res.set(r.referentiel_element_id, { ...r, row_id: Number(r.row_id) });
  return res;
}

/** The row as the sync left it is the new reference: hash and version refreshed. */
export function majProvenance(tx: Tx, id: number, hash: string | null, version: number, lot: Date) {
  return tx.$executeRawUnsafe(
    `UPDATE referentiel_provenance SET hash = $1, catalogue_version = $2, is_updated = true, updated_at = $3::timestamp WHERE id = $4`,
    hash, version, ts(lot), id);
}

export function versionProvenance(tx: Tx, id: number, version: number, lot: Date) {
  return tx.$executeRawUnsafe(
    `UPDATE referentiel_provenance SET catalogue_version = $1, is_updated = true, updated_at = $2::timestamp WHERE id = $3`, version, ts(lot), id);
}

export function insererProvenance(tx: Tx, table: string, rowId: number, cid: number, elementId: number, version: number, hash: string | null, lot: Date) {
  return tx.$executeRawUnsafe(
    `INSERT INTO referentiel_provenance (table_name, row_id, company_id, referentiel_element_id, catalogue_version, hash, source, lot, created_at, is_deleted)
     VALUES ($1, $2, $3, $4, $5, $6, 'catalogue', $7::timestamp, $7::timestamp, false)`, table, rowId, cid, elementId, version, hash, ts(lot));
}

/** « État actuel » counters of one reference-data table for one company. */
export interface EtatTableReferentiel {
  table: string; presente: boolean; dansModele: boolean; elementsModele: number; elementsRetires: number; lignes: number;
  avecProvenance: number; intactes: number; modifiees: number; supprimees: number; sansProvenance: number; absentes: number; horsModele: number;
}

export const etatVide = (table: string): EtatTableReferentiel => ({ table, presente: false, dansModele: false, elementsModele: 0,
  elementsRetires: 0, lignes: 0, avecProvenance: 0, intactes: 0, modifiees: 0, supprimees: 0, sansProvenance: 0, absentes: 0, horsModele: 0 });

/** Rolled back on purpose (dry run, state): carries the result out of the Structure transaction. */
export class Annulation<T> extends Error {
  constructor(readonly resultat: T) { super("annulation"); }
}
