import type { Contexte } from "./contexte";
import { EtapeRefusee } from "./contexte";

/** Raw client inside a Structure interactive transaction. */
export type Tx = { $queryRawUnsafe<T = unknown>(sql: string, ...p: unknown[]): Promise<T>; $executeRawUnsafe(sql: string, ...p: unknown[]): Promise<number> };
export type Spec = { table: string; id: string; societe: string; parent?: string; colonneParent?: string };
/** Column name → generated (identity or default). */
export type Colonnes = Map<string, boolean>;
export type Valeurs = Record<string, unknown>;

/** The 12 Structure tables seeded per company, in dependency order. */
export const TABLES: Spec[] = [
  { table: "Souche", id: "Id", societe: "IdSociete" },
  { table: "DoccurentPiece", id: "Id", societe: "IdSociete", parent: "Souche", colonneParent: "IdSouche" },
  { table: "StatutDocument", id: "Id", societe: "IdSociete", parent: "DoccurentPiece", colonneParent: "IdPiece" },
  { table: "Unite", id: "ID", societe: "IdSociete" },
  { table: "devise", id: "ID", societe: "IdSociete" },
  { table: "taxe", id: "ID", societe: "IdSociete" },
  { table: "Nature", id: "ID", societe: "IdSociete" },
  { table: "Categories", id: "id", societe: "IdSociete" },
  { table: "compte_general", id: "id", societe: "id_societe" },
  { table: "TableNumerotation", id: "Id", societe: "IdSociete" },
  { table: "taxe_processus", id: "id", societe: "id_societe" },
  { table: "taxe_processus_ligne", id: "id", societe: "id_societe", parent: "taxe_processus", colonneParent: "id_processus" },
];
export const CLES_PSEUDO = ["categorie_cle", "processus_cle", "taxe_cle"];
export const COLONNES_CREATEUR = ["Createur", "createur", "cbCreateur"];
export const COLONNES_DATE = ["Creation", "DateCreation", "date_creation"];

export const Q = (nom: string) => `"${nom.replace(/"/g, '""')}"`;

export async function colonnes(tx: Tx, tables: string[]) {
  const rows = await tx.$queryRawUnsafe<{ table_name: string; column_name: string; genere: boolean }[]>(
    `SELECT table_name, column_name, (is_identity = 'YES' OR column_default IS NOT NULL) AS genere
       FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ANY($1::text[])`, tables);
  const res = new Map<string, Colonnes>();
  for (const r of rows) {
    if (!res.has(r.table_name)) res.set(r.table_name, new Map());
    res.get(r.table_name)!.set(r.column_name, r.genere);
  }
  return res;
}

/** Real column name (exact, else the single case-insensitive match). */
export function colonne(cols: Colonnes, table: string, nom: string): string {
  if (cols.has(nom)) return nom;
  const t = [...cols.keys()].filter((k) => k.toLowerCase() === nom.toLowerCase());
  if (t.length === 1) return t[0];
  throw new EtapeRefusee(`Référentiel ${table} : colonne « ${nom} » absente de la table Structure.`);
}

export const colonnesCle = (cols: Colonnes, table: string, noms: string[]) => noms.map((n) => colonne(cols, table, n));

export function resoudre(cols: Map<string, Colonnes>, tables: string[]) {
  const reels = new Map<string, Spec>();
  for (const t of TABLES.filter((x) => tables.includes(x.table))) {
    const cs = cols.get(t.table);
    if (!cs) throw new EtapeRefusee(`Table Structure ${t.table} introuvable.`);
    reels.set(t.table, { ...t, id: colonne(cs, t.table, t.id), societe: colonne(cs, t.table, t.societe),
      colonneParent: t.colonneParent ? colonne(cs, t.table, t.colonneParent) : undefined });
  }
  return reels;
}

/** Natural key ("a|b") → id of the company's rows; the lowest id wins on a duplicate. */
export async function carteP(tx: Tx, spec: Spec, cle: string[], cid: number) {
  const expr = cle.map((c) => `${Q(c)}::text`).join(", ");
  const rows = await tx.$queryRawUnsafe<{ id: bigint; k: string | null }[]>(
    `SELECT ${Q(spec.id)}::bigint AS id, concat_ws('|', ${expr}) AS k FROM public.${Q(spec.table)} WHERE ${Q(spec.societe)} = $1 ORDER BY 1`, cid);
  const res = new Map<string, number>();
  for (const r of rows) if (!res.has(r.k ?? "")) res.set(r.k ?? "", Number(r.id));
  return res;
}

export async function inserer(tx: Tx, spec: Spec, cols: Colonnes, ligne: Valeurs): Promise<number> {
  for (const k of Object.keys(ligne)) if (k.toLowerCase() === spec.id.toLowerCase()) delete ligne[k];
  if (!cols.get(spec.id)) {
    const [m] = await tx.$queryRawUnsafe<{ n: bigint }[]>(`SELECT coalesce(max(${Q(spec.id)}), 0)::bigint + 1 AS n FROM public.${Q(spec.table)}`);
    ligne[spec.id] = Number(m.n);
  }
  const inconnu = Object.keys(ligne).find((k) => !cols.has(k));
  if (inconnu) throw new EtapeRefusee(`Référentiel ${spec.table} : colonne « ${inconnu} » absente de la table Structure.`);
  const liste = Object.keys(ligne).map(Q).join(", ");
  const [r] = await tx.$queryRawUnsafe<{ id: bigint }[]>(
    `INSERT INTO public.${Q(spec.table)} (${liste}) SELECT ${liste} FROM jsonb_populate_record(NULL::public.${Q(spec.table)}, $1::jsonb)
     RETURNING ${Q(spec.id)}::bigint AS id`, JSON.stringify(ligne));
  return Number(r.id);
}

/** sha-256 of the seeded value columns of one row (equal hash = the tenant did not edit it). */
export async function hashLigne(tx: Tx, spec: Spec, rowId: number, cid: number, cles: string[]) {
  const [r] = await tx.$queryRawUnsafe<{ h: string | null }[]>(
    `SELECT encode(sha256(convert_to(coalesce(
        (SELECT jsonb_object_agg(k.key, k.value) FROM jsonb_each(to_jsonb(x)) k WHERE k.key = ANY($1::text[])),
        '{}'::jsonb)::text, 'UTF8')), 'hex') AS h
       FROM public.${Q(spec.table)} x WHERE x.${Q(spec.id)} = $2 AND x.${Q(spec.societe)} = $3`, cles, rowId, cid);
  return r?.h ?? null;
}

/** Value columns of an element (minus pseudo keys, id, company, parent FK), real names, sorted. */
export function clesValeurs(spec: Spec, cols: Colonnes, valeurs: Valeurs) {
  const res = new Set<string>();
  for (const k of Object.keys(valeurs).filter((k) => !CLES_PSEUDO.includes(k))) {
    const c = colonne(cols, spec.table, k);
    if (c === spec.id || c === spec.societe || c === spec.colonneParent) continue;
    res.add(c);
  }
  return [...res].sort();
}

/** Structure templates of the catalogue for the subscribed modules, with their live elements. */
export async function modeles(ctx: Pick<Contexte, "abonnement">, modules: Set<number>, avecRetires = false) {
  const referentiels = (await ctx.abonnement.referentiel.findMany({ where: { base: "Structure", semeALApprobation: true, OR: [{ isDeleted: false }, { isDeleted: null }] } }))
    .filter((r) => r.moduleId == null || modules.has(r.moduleId));
  const inconnues = referentiels.map((r) => r.tableCible).filter((t) => !TABLES.some((x) => x.table === t));
  if (inconnues.length) throw new EtapeRefusee(`Référentiel(s) sans règle de provisionnement : ${inconnues.join(", ")}.`);
  const elements = await ctx.abonnement.referentielElement.findMany({
    where: { referentielId: { in: referentiels.map((r) => r.id) }, OR: [{ isDeleted: false }, { isDeleted: null }], ...(avecRetires ? {} : { retire: false }) },
    orderBy: [{ ordre: "asc" }, { id: "asc" }],
  });
  return { referentiels, elements };
}
