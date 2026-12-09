import { maintenant, sha256, ts } from "../provisionnement/contexte";
import { action, ActionSync, AJOUT, CONSERVE, DIVERGENT, INFO, ordinal, PERIMETRES } from "./actions";
import type { ContexteSync, PerimetreSync } from "./contexte-sync";

type Perm = { id: string; name: string };

/** « État actuel » of the company's SuperAdmin role (GET synchronisations/:companyId/etat?perimetre=roles). */
export interface EtatRole {
  existe: boolean; nom: string | null; liens: number; liensAbonnement: number; liensFonctionnels: number;
  manquantsAbonnement: number; manquantsFonctionnels: number; sansPermission: number; extras: number;
  provenance: "intact" | "modifie" | "absent";
}

/** Same as saga step 6: sha-256 of the names, lower case, distinct, sorted ordinal, joined by « \n ». */
export const empreinte = (noms: string[]) => sha256([...new Set(noms.map((n) => n.toLowerCase()))].sort(ordinal).join("\n"));

/** What the perimeter reads for one company; null = no SuperAdmin role. Company id on every Identitydb read. */
async function lire(ctx: ContexteSync) {
  const cid = ctx.companyId;
  const db = ctx.identite;
  const [role] = await db.$queryRawUnsafe<{ id: string; name: string }[]>(
    `SELECT "Id"::text AS id, "Name" AS name FROM "AspNetRoles" WHERE "IdSociete" = $1 AND "NormalizedName" = 'SUPERADMIN' ORDER BY "Name" LIMIT 1`, cid);
  if (!role) return null;
  const noms = await ctx.noms();
  const parNom = new Map<string, Perm>();
  for (const p of await db.$queryRawUnsafe<Perm[]>(
    `SELECT "Id"::text AS id, "Name" AS name FROM "Permissions" WHERE "IdSociete" = $1 AND "IsDeleted" = false ORDER BY "Id"::text`, cid))
    if (noms.has(p.name.toLowerCase()) && !parNom.has(p.name.toLowerCase())) parNom.set(p.name.toLowerCase(), p);
  const permissionsSociete = [...parNom.values()];
  const fonctionnels = await db.$queryRawUnsafe<Perm[]>(
    `SELECT "Id"::text AS id, "Name" AS name FROM "Permissions" WHERE "IdSociete" IS NULL AND "IsDeleted" = false AND "Name" LIKE 'Fonction.%'`);
  const sansPermission = [...noms.keys()].filter((n) => !parNom.has(n)).length;
  const liens = await db.$queryRawUnsafe<Perm[]>(
    `SELECT p."Id"::text AS id, p."Name" AS name FROM "RolePermissions" rp JOIN "Permissions" p ON p."Id" = rp."PermissionId" WHERE rp."RoleId" = $1::uuid`, role.id);
  const idsLies = new Set(liens.map((l) => l.id));
  const idsAbonnement = new Set(permissionsSociete.map((p) => p.id));
  const idsFonctionnels = new Set(fonctionnels.map((p) => p.id));
  const cibles = [...permissionsSociete, ...fonctionnels];
  const aAjouter = cibles.filter((p) => !idsLies.has(p.id));
  const idsCibles = new Set(cibles.map((p) => p.id));
  const [provenance] = await db.$queryRawUnsafe<{ id: number; hash: string | null }[]>(
    `SELECT id, hash FROM role_provenance WHERE role_id = $1::uuid AND company_id = $2 AND is_deleted IS NOT TRUE ORDER BY id LIMIT 1`, role.id, cid);
  const intact = !!provenance && provenance.hash === empreinte(liens.map((l) => l.name));
  return {
    role, sansPermission, liens, aAjouter, provenance: provenance ?? null, intact,
    manquantsAbonnement: aAjouter.filter((p) => idsAbonnement.has(p.id)).length,
    manquantsFonctionnels: aAjouter.filter((p) => idsFonctionnels.has(p.id)).length,
    liensAbonnement: liens.filter((l) => idsAbonnement.has(l.id)).length,
    liensFonctionnels: liens.filter((l) => idsFonctionnels.has(l.id)).length,
    extras: liens.filter((l) => !idsCibles.has(l.id)).length,
  };
}

/** Read-only state of the company's SuperAdmin role. Writes nothing. */
export async function etatRole(ctx: ContexteSync): Promise<EtatRole> {
  const l = await lire(ctx);
  if (!l) return { existe: false, nom: null, liens: 0, liensAbonnement: 0, liensFonctionnels: 0, manquantsAbonnement: 0,
    manquantsFonctionnels: 0, sansPermission: 0, extras: 0, provenance: "absent" };
  return { existe: true, nom: l.role.name, liens: l.liens.length, liensAbonnement: l.liensAbonnement, liensFonctionnels: l.liensFonctionnels,
    manquantsAbonnement: l.manquantsAbonnement, manquantsFonctionnels: l.manquantsFonctionnels, sansPermission: l.sansPermission,
    extras: l.extras, provenance: !l.provenance ? "absent" : l.intact ? "intact" : "modifie" };
}

/**
 * Perimeter `roles` (port of PerimetreRoles, D-SAAS-18.3). Only the company's SuperAdmin role: its links = every company
 * permission of an entitled name + the global Fonction.* rights, as saga step 6. Missing links added; extra links kept and
 * counted; no role is created. role_provenance: hash refreshed only when the role was untouched, else divergent.
 */
export const perimetreRoles: PerimetreSync = {
  nom: PERIMETRES.roles,
  async traiter(ctx: ContexteSync): Promise<ActionSync[]> {
    const nom = PERIMETRES.roles;
    const actions: ActionSync[] = [];
    const l = await lire(ctx);
    if (!l) return [action(nom, "AspNetRoles", "SUPERADMIN", INFO, "Rôle SuperAdmin absent : rien à synchroniser.")];
    if (l.sansPermission > 0)
      actions.push(action(nom, "Permissions", "sans_permission", INFO,
        `${l.sansPermission} droit(s) abonné(s) sans permission de la société : lancez le périmètre droits.`));
    if (!ctx.appliquer && ctx.fonctionsCibles && l.sansPermission > 0)
      actions.push(action(nom, "RolePermissions", "apres_droits", INFO,
        `Les liens vers les ${l.sansPermission} permission(s) que le périmètre droits va ajouter sont comptés au moment du run.`));
    for (const p of l.aAjouter) actions.push(action(nom, "RolePermissions", `nom:${p.name}`, AJOUT));
    if (l.extras > 0)
      actions.push(action(nom, "RolePermissions", "hors_abonnement", CONSERVE, `${l.extras} lien(s) du rôle SuperAdmin hors abonnement, conservés.`));
    if (l.provenance && !l.intact)
      actions.push(action(nom, "role_provenance", `role:${l.role.id}`, DIVERGENT,
        "Rôle SuperAdmin modifié par la société : liens manquants ajoutés, empreinte conservée."));

    if (ctx.appliquer && l.aAjouter.length > 0)
      await ctx.identite.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          `INSERT INTO "RolePermissions" ("RoleId", "PermissionId") SELECT $1::uuid, p::uuid FROM unnest($2::text[]) p`,
          l.role.id, l.aAjouter.map((p) => p.id));
        if (l.provenance && l.intact)
          await tx.$executeRawUnsafe(
            `UPDATE role_provenance SET hash = $1, is_updated = true, updated_at = $2::timestamp WHERE id = $3`,
            empreinte([...l.liens.map((x) => x.name), ...l.aAjouter.map((p) => p.name)]), ts(maintenant()), l.provenance.id);
      }, { timeout: 120_000 });
    return actions;
  },
};
