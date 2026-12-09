import { hashLigne, Q, type Colonnes, type Spec, type Tx, type Valeurs } from "../provisionnement/referentiels-sql";
import { action, ActionSync, CONSERVE, DIVERGENT, INFO, MAJ, PERIMETRES, RETRAIT } from "./actions";
import { colonne } from "../provisionnement/referentiels-sql";
import { INACTIVITE, majProvenance, versionProvenance, valeursParColonne, type EtatTableReferentiel, type Provenance } from "./referentiels-outils";

/** One table of the walk: Structure transaction, resolved spec, its columns, counters (state mode), lot time. */
export interface Passe {
  tx: Tx; cid: number; appliquer: boolean; t: Spec; cols: Colonnes; compte: EtatTableReferentiel | null; lot: Date; actions: ActionSync[];
}

type Element = { id: number; version: number; retire: boolean };

/**
 * A template element whose provenance row exists. Row deleted by the company → conserve (not recreated). Element retired →
 * an untouched row is marked inactive (table with an inactivity column), an edited one is divergent. Element newer than the
 * provenance → untouched row (typed hash equal) updated, edited row divergent, never overwritten.
 */
export async function traiterProvenance(p: Passe, e: Element, prov: Provenance, valeurs: Valeurs, cv: string[]) {
  const { tx, t, cid, compte } = p;
  const nom = PERIMETRES.referentiels;
  const cle = `element:${e.id}`;
  const hashSociete = await hashLigne(tx, t, prov.row_id, cid, cv);
  if (compte) {
    if (hashSociete == null) compte.supprimees++;
    else if (hashSociete === prov.hash) compte.intactes++;
    else compte.modifiees++;
  }
  if (hashSociete == null) {
    p.actions.push(action(nom, t.table, cle, CONSERVE, "Ligne supprimée par la société : non recréée."));
    return;
  }
  const ou = `WHERE x.${Q(t.id)} = $2 AND x.${Q(t.societe)} = $3`;
  const depuis = `jsonb_populate_record(NULL::public.${Q(t.table)}, $1::jsonb) v`;
  if (e.retire) {
    if (hashSociete !== prov.hash) {
      p.actions.push(action(nom, t.table, cle, DIVERGENT, "Élément retiré du modèle, ligne modifiée par la société : conservée."));
      return;
    }
    const ina = INACTIVITE[t.table];
    if (!ina) {
      p.actions.push(action(nom, t.table, cle, INFO, "Élément retiré : la table n'a pas de colonne d'inactivité, ligne gardée."));
      return;
    }
    const col = colonne(p.cols, t.table, ina.colonne);
    const j = JSON.stringify({ [col]: ina.valeur });
    const [r] = await tx.$queryRawUnsafe<{ d: boolean | null }[]>(
      `SELECT x.${Q(col)} IS DISTINCT FROM v.${Q(col)} AS d FROM public.${Q(t.table)} x, ${depuis} ${ou}`, j, prov.row_id, cid);
    if (r?.d === true) {
      p.actions.push(action(nom, t.table, cle, RETRAIT, `${col} → inactif`));
      if (p.appliquer) {
        await tx.$executeRawUnsafe(`UPDATE public.${Q(t.table)} x SET ${Q(col)} = v.${Q(col)} FROM ${depuis} ${ou}`, j, prov.row_id, cid);
        await majProvenance(tx, prov.id, await hashLigne(tx, t, prov.row_id, cid, cv), e.version, p.lot);
      }
    }
    return;
  }
  if (e.version <= (prov.catalogue_version ?? 0)) return; // up to date
  if (hashSociete !== prov.hash) {
    p.actions.push(action(nom, t.table, cle, DIVERGENT, "Ligne modifiée par la société : conservée."));
    return;
  }
  if (cv.length === 0) {
    // Nothing to write: only the version moves (no pending maj).
    p.actions.push(action(nom, t.table, cle, INFO,
      `version ${prov.catalogue_version ?? ""} → ${e.version} : aucune colonne de valeur, version seule mise à jour.`));
    if (p.appliquer) await versionProvenance(tx, prov.id, e.version, p.lot);
    return;
  }
  p.actions.push(action(nom, t.table, cle, MAJ, `version ${prov.catalogue_version ?? ""} → ${e.version}`));
  if (p.appliquer) {
    // Keyed by the REAL column names; id / company / parent FK never come from a template value.
    const j = JSON.stringify(valeursParColonne(t, p.cols, valeurs));
    const set = cv.map((k) => `${Q(k)} = v.${Q(k)}`).join(", ");
    await tx.$executeRawUnsafe(`UPDATE public.${Q(t.table)} x SET ${set} FROM ${depuis} ${ou}`, j, prov.row_id, cid);
    await majProvenance(tx, prov.id, await hashLigne(tx, t, prov.row_id, cid, cv), e.version, p.lot);
  }
}
