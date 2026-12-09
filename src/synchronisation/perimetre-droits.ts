import { maintenant, ts } from "../provisionnement/contexte";
import { etapePermissions } from "../provisionnement/etapes5-6";
import type { FonctionResolue } from "../provisionnement/snapshot";
import { resoudre } from "../workflow/composition/resolveur";
import { action, ActionSync, AJOUT, CONSERVE, ecrit, INFO, MAJ, ordinal, PERIMETRES, RETRAIT } from "./actions";
import type { ContexteSync, PerimetreSync } from "./contexte-sync";

const vivant = { OR: [{ isDeleted: false }, { isDeleted: null }] };
const DU_PACKAGE = ["package", "dependance"];

/**
 * Perimeter `droits` (port of PerimetreDroits, D-SAAS-18 Q5). Target = the one resolver over the subscription's package minus
 * its stored exclusions. Subscription: missing entitlements added; entitlements outside the target retired (is_deleted, never
 * deleted) when their source is package / dependance; choix / reprise kept, reported, still entitled. Identitydb applied by
 * saga step 5's code. A custom selection (no package_id) has no droits sync.
 */
export const perimetreDroits: PerimetreSync = {
  nom: PERIMETRES.droits,
  async traiter(ctx: ContexteSync): Promise<ActionSync[]> {
    const nom = PERIMETRES.droits;
    const actions: ActionSync[] = [];
    const sub = ctx.abonne;
    if (sub.packageId == null) {
      actions.push(action(nom, "subscriptions_entitlements", `abonnement:${sub.id}`, INFO, "Sélection sur mesure : rien à synchroniser."));
      return actions;
    }
    const db = ctx.abonnement;
    const exclus = [...new Set((await db.subscriptionExclusion.findMany({
      where: { subscriptionId: sub.id, ...vivant }, select: { moduleId: true } })).map((x) => x.moduleId))];
    const cible = resoudre(ctx.catalogue, { forme: "package", packageId: sub.packageId, modulesExclus: exclus });
    const actuels = await db.subscriptionEntitlement.findMany({
      where: { subscriptionId: sub.id, ...vivant }, select: { id: true, functionId: true, moduleId: true, source: true } });
    const idsActuels = new Set(actuels.map((e) => e.functionId));
    const idsCible = new Set(cible.fonctions.map((f) => f.function_id));
    const t = maintenant();

    const ajouts = cible.fonctions.filter((f) => !idsActuels.has(f.function_id));
    for (const f of ajouts) actions.push(action(nom, "subscriptions_entitlements", `fonction:${f.function_id}`, AJOUT, f.source));
    // Outside the target: only what the package brought is retired; choix / reprise are kept and stay entitled.
    const gardes = actuels.filter((e) => !idsCible.has(e.functionId) && !DU_PACKAGE.includes(e.source));
    for (const e of gardes)
      actions.push(action(nom, "subscriptions_entitlements", `fonction:${e.functionId}`, CONSERVE, `Hors package mais source « ${e.source} » : conservé.`));
    ctx.fonctionsCibles = [...cible.fonctions,
      ...gardes.map((e): FonctionResolue => ({ function_id: e.functionId, module_id: e.moduleId, source: e.source }))];
    const retraits = actuels.filter((e) => !idsCible.has(e.functionId) && DU_PACKAGE.includes(e.source));
    for (const e of retraits) actions.push(action(nom, "subscriptions_entitlements", `fonction:${e.functionId}`, RETRAIT, e.source));

    // Identitydb diff (company rows only).
    const noms = await ctx.noms();
    const cid = ctx.companyId;
    const tenus = new Set((await ctx.identite.$queryRawUnsafe<{ n: string }[]>(
      `SELECT "Name" AS n FROM "Permissions" WHERE "IdSociete" = $1 AND "IsDeleted" = false`, cid)).map((r) => r.n.toLowerCase()));
    const tries = [...noms.values()].sort(ordinal);
    for (const n of tries.filter((x) => !tenus.has(x.toLowerCase()))) actions.push(action(nom, "Permissions", `nom:${n}`, AJOUT));
    const horsAbonnement = [...tenus].filter((n) => !noms.has(n)).length;
    if (horsAbonnement > 0)
      actions.push(action(nom, "Permissions", "hors_abonnement", CONSERVE, `${horsAbonnement} permission(s) de la société hors abonnement, conservées.`));

    const lignes = await ctx.identite.$queryRawUnsafe<{ id: number; nom: string; retire: boolean }[]>(
      `SELECT id, nom, retire FROM droits_abonnement WHERE id_societe = $1 ORDER BY id`, cid);
    const parNom = new Map<string, { nom: string; retire: boolean }>();
    for (const l of lignes) if (!parNom.has(l.nom.toLowerCase())) parNom.set(l.nom.toLowerCase(), l);
    for (const n of tries) {
      const d = parNom.get(n.toLowerCase());
      if (!d) actions.push(action(nom, "droits_abonnement", `nom:${n}`, AJOUT));
      else if (d.retire) actions.push(action(nom, "droits_abonnement", `nom:${n}`, MAJ, "rétabli"));
    }
    for (const d of lignes.filter((x) => !x.retire && !noms.has(x.nom.toLowerCase())))
      actions.push(action(nom, "droits_abonnement", `nom:${d.nom}`, RETRAIT));

    if (!ctx.appliquer) return actions;
    if (ajouts.length || retraits.length)
      await db.$transaction(async (tx) => {
        if (ajouts.length)
          await tx.subscriptionEntitlement.createMany({ data: ajouts.map((f) => ({
            subscriptionId: sub.id, moduleId: f.module_id, functionId: f.function_id, source: f.source, createdAt: t })) });
        if (retraits.length)
          await tx.subscriptionEntitlement.updateMany({ where: { id: { in: retraits.map((e) => e.id) } },
            data: { isDeleted: true, deletedAt: t, isUpdated: true, updatedAt: t } });
      });
    const aIdentite = actions.some((a) => (a.table === "Permissions" || a.table === "droits_abonnement") && ecrit(a));
    if (aIdentite && noms.size > 0) await etapePermissions.executer(ctx.pourEtape(ctx.fonctionsCibles));
    else if (noms.size === 0)
      // Nothing entitled any more: step 5 refuses an empty set, so the live names are retired here (never deleted).
      await ctx.identite.$executeRawUnsafe(
        `UPDATE droits_abonnement SET retire = true, maj = $1::timestamp WHERE id_societe = $2 AND retire = false`, ts(maintenant()), cid);
    return actions;
  },
};
