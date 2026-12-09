import { BadRequestException, ConflictException, HttpException } from "@nestjs/common";
import { EtapeRefusee } from "../provisionnement/contexte";
import { ActionSync, PERIMETRES, resumer, signature } from "./actions";
import type { PerimetreSync } from "./contexte-sync";
import { perimetreDroits } from "./perimetre-droits";
import { perimetreParametres } from "./perimetre-parametres";
import { perimetreReferentiels } from "./perimetre-referentiels";
import { perimetreRoles } from "./perimetre-roles";

export const VALIDITE_DRY_RUN_MS = 30 * 60_000;
export const VERROU_SYNCHRO = 842115;
export const MAX_ACTIONS_STOCKEES = 5000;
export const MODE = { dryRun: "dry_run", run: "run" } as const;
export const STATUT = { enCours: "EnCours", termine: "Termine", echec: "Echec" } as const;

/** Perimeters of a request; `tout` = droits first (roles and reference data follow the new entitlement). */
export function perimetres(p: string): PerimetreSync[] {
  switch (p) {
    case PERIMETRES.droits: return [perimetreDroits];
    case PERIMETRES.parametres: return [perimetreParametres];
    case PERIMETRES.referentiels: return [perimetreReferentiels];
    case PERIMETRES.roles: return [perimetreRoles];
    case PERIMETRES.tout: return [perimetreDroits, perimetreParametres, perimetreReferentiels, perimetreRoles];
    default: throw new EtapeRefusee(`Périmètre inconnu : « ${p} ». Valeurs : tout, droits, parametres, referentiels, roles.`);
  }
}

export const normaliser = (p?: string | null) => (p?.trim() ? p.trim().toLowerCase() : PERIMETRES.tout);

/** JSON stored in synchronisations.resultat (undefined dropped, like WhenWritingNull). */
export const json = (o: unknown) => JSON.parse(JSON.stringify(o)) as unknown;

export const resultatDryRun = (actions: ActionSync[]) => json({
  signature: signature(actions), resume: resumer(actions), actions_total: actions.length, actions: actions.slice(0, MAX_ACTIONS_STOCKEES),
});

type Ligne = { id: number; companyId: number; mode: string; perimetre: string; statut: string; debut: Date; fin: Date | null; resultat: unknown };

export const versDto = (s: Ligne) =>
  ({ id: s.id, companyId: s.companyId, mode: s.mode, perimetre: s.perimetre, statut: s.statut, debut: s.debut, fin: s.fin, resultat: s.resultat ?? null });

/** One history line: resume, reste, erreur, dryRunId read from the stored result. */
export function versResume(s: Ligne) {
  const r = (s.resultat && typeof s.resultat === "object" ? s.resultat : {}) as Record<string, unknown>;
  const apres = r.apres as { reste?: unknown } | undefined;
  return {
    id: s.id, mode: s.mode, perimetre: s.perimetre, statut: s.statut, debut: s.debut, fin: s.fin,
    resume: r.resume ?? null,
    reste: typeof apres?.reste === "number" ? apres.reste : null,
    erreur: typeof r.erreur === "string" ? r.erreur : null,
    dryRunId: typeof r.dry_run_id === "number" ? r.dry_run_id : null,
  };
}

export const lireSignature = (resultat: unknown) => {
  const s = (resultat as { signature?: unknown } | null)?.signature;
  return typeof s === "string" ? s : null;
};

/** A business refusal (sync or composition), whose message is shown as written. */
export const estRefus = (e: unknown) => e instanceof EtapeRefusee || (e instanceof HttpException && e.getStatus() < 500);

/** Business refusals → 400 (409 for a run already in progress), with the French message. */
export async function refus<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof EtapeRefusee)
      throw e.message.includes("déjà en cours") || e.message.includes("est en cours") ? new ConflictException(e.message) : new BadRequestException(e.message);
    throw e;
  }
}
