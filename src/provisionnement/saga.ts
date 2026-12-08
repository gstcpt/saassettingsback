import { Contexte, EchecForce, Etape, EtapeRefusee, maintenant } from "./contexte";
import { etapeAbonnement, etapeSociete } from "./etapes1-2";
import { etapeParametres } from "./etape3";
import { etapeReferentiels } from "./etape4";
import { etapePermissions, etapeRoleSuperAdmin } from "./etapes5-6";
import { etapeActivation, etapeCompteSuperAdmin } from "./etapes7-8";

export const ETAPES: Etape[] = [
  etapeSociete, etapeAbonnement, etapeParametres, etapeReferentiels,
  etapePermissions, etapeRoleSuperAdmin, etapeCompteSuperAdmin, etapeActivation,
];
export const PLAN = ETAPES.map((e) => ({ numero: e.numero, nom: e.nom }));
const DERNIERE = Math.max(...ETAPES.map((e) => e.numero));

/** Message stored on a failed step: a refusal as written, anything else without its technical detail. */
export function messageEchec(n: number, e: unknown): string {
  if (e instanceof EtapeRefusee || e instanceof EchecForce) return e.message;
  const type = (e as { constructor?: { name?: string } })?.constructor?.name ?? "Error";
  return `Erreur technique à l’étape ${n} (${type}). Détail dans le journal du serveur.`;
}

/** Runs the steps in order, skipping those already done. Stops at the first failure and records it. */
export async function executerSaga(ctx: Contexte): Promise<void> {
  for (const etape of ETAPES) {
    const ligne = ctx.course.etapes.find((e) => e.numero === etape.numero)!;
    if (ligne.statut === "Fait") continue;
    try {
      Object.assign(ligne, { statut: "EnCours", tentatives: ligne.tentatives + 1, debut: maintenant(), fin: null, erreur: null });
      ctx.course.etapeCourante = etape.numero;
      ctx.course.updatedAt = maintenant(); // heartbeat
      await ctx.courses.sauver(ctx.course);
      const res = await etape.executer(ctx);
      if (ctx.echecForce === etape.numero) throw new EchecForce(etape.numero);
      Object.assign(ligne, { statut: "Fait", resultat: res ?? null, fin: maintenant() });
      ctx.course.updatedAt = maintenant();
      if (etape.numero === DERNIERE) {
        ctx.course.statut = "Termine";
        ctx.course.fin = maintenant();
      }
      await ctx.courses.sauver(ctx.course);
      if (etape.numero === DERNIERE)
        await ctx.abonnement.subscriptionRequest.update({ where: { id: ctx.demande.id }, data: { status: "Active", updatedAt: maintenant() } });
    } catch (e) {
      await enregistrerEchec(ctx, etape.numero, e);
      return;
    }
  }
}

async function enregistrerEchec(ctx: Contexte, n: number, e: unknown) {
  ctx.motDePasseGenere = undefined;
  if (e instanceof EtapeRefusee || e instanceof EchecForce)
    ctx.journal.warn(`Provisionnement demande ${ctx.demande.id} : étape ${n} refusée — ${(e as Error).message}`);
  else ctx.journal.error(`Provisionnement demande ${ctx.demande.id} : étape ${n} en échec`, (e as Error)?.stack ?? String(e));
  ctx.course = await ctx.courses.recharger(ctx.course.id);
  const ligne = ctx.course.etapes.find((x) => x.numero === n)!;
  Object.assign(ligne, { statut: "Echec", erreur: messageEchec(n, e), fin: maintenant() });
  Object.assign(ctx.course, { statut: "Echec", etapeCourante: n, updatedAt: maintenant() });
  await ctx.courses.sauver(ctx.course);
  await ctx.abonnement.subscriptionRequest.update({
    where: { id: ctx.demande.id }, data: { status: "ProvisioningFailed", updatedAt: maintenant() } });
}
