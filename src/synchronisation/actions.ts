import { sha256 } from "../provisionnement/contexte";

/** Kinds of a sync action (SAAS_DESIGN § 5; port of ActionSyncType). */
export const AJOUT = "ajout";
/** Template changed, company row untouched (hash equal): updated. */
export const MAJ = "maj";
/** No longer in the catalogue / entitlement: marked retired or inactive, never deleted. */
export const RETRAIT = "retrait";
/** The company changed it: kept as is, reported. */
export const DIVERGENT = "divergent";
/** Company data the sync never touches: reported. */
export const CONSERVE = "conserve";
/** Nothing to do here, explained. */
export const INFO = "info";

/** Kinds that make the diff (signature of a dry run, « reste » after a run). */
export const SIGNANTS = [AJOUT, MAJ, RETRAIT, DIVERGENT];
/** Kinds a run writes. */
export const ECRITS = [AJOUT, MAJ, RETRAIT];

export const PERIMETRES = { tout: "tout", droits: "droits", parametres: "parametres", referentiels: "referentiels", roles: "roles" } as const;

export interface ActionSync {
  perimetre: string;
  table: string;
  cle: string;
  action: string;
  detail?: string;
}

export const action = (perimetre: string, table: string, cle: string, act: string, detail?: string | null): ActionSync =>
  detail == null ? { perimetre, table, cle, action: act } : { perimetre, table, cle, action: act, detail };

export const ecrit = (a: ActionSync) => ECRITS.includes(a.action);

/** Ordinal string comparison (C# StringComparer.Ordinal). */
export const ordinal = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** sha-256 of the sorted ajout / maj / retrait / divergent actions. */
export function signature(actions: ActionSync[]): string {
  return sha256(actions
    .filter((a) => SIGNANTS.includes(a.action))
    .map((a) => `${a.perimetre}|${a.table}|${a.cle}|${a.action}`)
    .sort(ordinal)
    .join("\n"));
}

export interface LigneResume {
  perimetre: string; table: string; ajout: number; maj: number; retrait: number; divergent: number; conserve: number; info: number;
}

/** Counts per (perimeter, table). */
export function resumer(actions: ActionSync[]): LigneResume[] {
  const groupes = new Map<string, LigneResume>();
  for (const a of actions) {
    const k = `${a.perimetre}\u0000${a.table}`;
    let l = groupes.get(k);
    if (!l) groupes.set(k, (l = { perimetre: a.perimetre, table: a.table, ajout: 0, maj: 0, retrait: 0, divergent: 0, conserve: 0, info: 0 }));
    if (a.action in l) (l as unknown as Record<string, number>)[a.action]++;
  }
  return [...groupes.values()].sort((x, y) => ordinal(x.perimetre, y.perimetre) || ordinal(x.table, y.table));
}
