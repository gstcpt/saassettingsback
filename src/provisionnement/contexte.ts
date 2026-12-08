import { createHash } from "node:crypto";
import type { Logger } from "@nestjs/common";
import type { IdentityPrisma, StructurePrisma, SubscriptionPrisma } from "../prisma/prisma.services";
import type { Courses, CourseLue } from "./courses";
import type { Snapshot } from "./snapshot";

/** A business refusal: its message is shown as written to the ROOT. */
export class EtapeRefusee extends Error {
  override name = "EtapeRefusee";
}

/** Failure forced in development (PROVISIONNEMENT_ECHEC_ETAPE) to test the retry. */
export class EchecForce extends Error {
  override name = "EchecForce";
  constructor(n: number) {
    super(`Échec forcé à l’étape ${n} (PROVISIONNEMENT_ECHEC_ETAPE, développement).`);
  }
}

export interface Demande {
  id: number;
  buyerCompanyTitle: string;
  buyerEmail: string;
  prixTotal: number | null;
}

/** State shared by the 8 steps of one run. */
export interface Contexte {
  abonnement: SubscriptionPrisma;
  identite: IdentityPrisma;
  structure: StructurePrisma;
  courses: Courses;
  journal: Logger;
  demande: Demande;
  snapshot: Snapshot;
  course: CourseLue;
  echecForce?: number;
  motDePasseGenere?: string;
}

export interface Etape {
  numero: number;
  nom: string;
  executer(ctx: Contexte): Promise<unknown>;
}

/** UTC wall time, stored in "timestamp without time zone" columns. */
export const maintenant = () => new Date();

/** Parameter for a raw "timestamp without time zone" (cast with ::timestamp). */
export const ts = (d: Date) => d.toISOString().replace("Z", "");

export const sha256 = (texte: string) => createHash("sha256").update(texte, "utf8").digest("hex");

export function companyId(ctx: Contexte): number {
  if (ctx.course.companyId == null) throw new EtapeRefusee("Société de la course inconnue : l’étape 1 n’est pas faite.");
  return ctx.course.companyId;
}

export function subscriptionId(ctx: Contexte, etape = 2): number {
  if (ctx.course.subscriptionId == null)
    throw new EtapeRefusee(`Abonnement de la course inconnu : l’étape ${etape} n’est pas faite.`);
  return ctx.course.subscriptionId;
}

/** Result of a step already done (Fait), or null. */
export function resultat<T = Record<string, unknown>>(ctx: Contexte, numero: number): T | null {
  const e = ctx.course.etapes.find((x) => x.numero === numero && x.statut === "Fait");
  return (e?.resultat as T) ?? null;
}

/** Heartbeat: a run whose updated_at is older than 10 minutes counts as interrupted. */
export async function signalerVie(ctx: Contexte) {
  await ctx.abonnement.provisioning.update({ where: { id: ctx.course.id }, data: { updatedAt: maintenant() } });
}
