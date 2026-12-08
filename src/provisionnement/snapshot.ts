import { EtapeRefusee } from "./contexte";

export interface FonctionResolue {
  function_id: number;
  module_id: number;
  source: string;
}

/** Request snapshot, version 1 (written by the public wizard). */
export interface Snapshot {
  v: number;
  forme: "package" | "selection";
  package_id?: number | null;
  modules_exclus?: number[] | null;
  duree: string;
  settings?: Record<string, number> | null;
  societe: { raison_sociale?: string | null; admin_email?: string | null; admin_telephone?: string | null };
  resolu: { functions: FonctionResolue[]; modules: number[] };
  prix: { prix_annuel?: number | null; total?: number | null; regle?: string | null };
}

/** Reads the snapshot, or refuses it (unknown version, missing parts). */
export function lireSnapshot(demandeId: number, brut: unknown): Snapshot {
  const s = (typeof brut === "string" ? safeParse(brut) : brut) as Snapshot | null;
  const ok =
    s && s.v === 1 && (s.forme === "package" || s.forme === "selection") && s.societe && s.prix &&
    s.resolu && Array.isArray(s.resolu.functions) && Array.isArray(s.resolu.modules);
  if (!ok) throw new EtapeRefusee(`Snapshot de la demande ${demandeId} illisible (version inconnue ou contenu invalide).`);
  s.duree = s.duree || "1a";
  return s;
}

function safeParse(t: string): unknown {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

/** Master key id → chosen master value id. */
export function choix(s: Snapshot): Map<number, number> {
  return new Map(Object.entries(s.settings ?? {}).map(([k, v]) => [Number(k), Number(v)]));
}

/** End date from the snapshot length (default one year). */
export function fin(debut: Date, duree: string | null | undefined): Date {
  const d = new Date(debut);
  const mois: Record<string, number> = { "3m": 3, "6m": 6, "2a": 24, "3a": 36, vie: 1188 };
  d.setUTCMonth(d.getUTCMonth() + (mois[duree ?? ""] ?? 12));
  return d;
}
