import { randomUUID } from "node:crypto";
import { companyId, Etape, EtapeRefusee, maintenant, sha256, ts } from "./contexte";
import { lireDroits } from "./droits";
import { societeExistante } from "./etapes1-2";

/** Step 5: the company's Identity permissions and its subscribed rights (droits_abonnement). */
export const etapePermissions: Etape = {
  numero: 5,
  nom: "Permissions",
  async executer(ctx) {
    const cid = companyId(ctx);
    const { noms, infos } = await lireDroits(ctx);
    if (!noms.length) throw new EtapeRefusee("Aucun droit résolu pour cette demande (snapshot sans fonction cataloguée).");
    const t = maintenant();
    return ctx.identite.$transaction(async (tx) => {
      const tenues = new Set((await tx.$queryRawUnsafe<{ n: string }[]>(
        `SELECT "Name" AS n FROM "Permissions" WHERE "IdSociete" = $1 AND "IsDeleted" = false`, cid)).map((r) => r.n));
      let ajoutees = 0;
      for (const nom of noms) {
        if (tenues.has(nom)) continue;
        const info = infos.get(nom.toLowerCase());
        const module = info?.solution || (nom.includes(".") ? nom.slice(0, nom.indexOf(".")) : nom);
        await tx.$executeRawUnsafe(
          `INSERT INTO "Permissions" ("Id", "Name", "Description", "Module", "IdSociete", "CreatedAtUtc", "IsDeleted")
           VALUES ($1::uuid, $2, $3, $4, $5, $6::timestamptz, false)`,
          randomUUID(), nom, info?.title ?? null, module, cid, t.toISOString());
        tenues.add(nom);
        ajoutees++;
      }
      const lignes = await tx.$queryRawUnsafe<{ id: number; nom: string; retire: boolean }[]>(
        `SELECT id, nom, retire FROM droits_abonnement WHERE id_societe = $1`, cid);
      const parNom = new Map(lignes.map((l) => [l.nom.toLowerCase(), l]));
      const voulus = new Set(noms.map((n) => n.toLowerCase()));
      let ajoutes = 0, retablis = 0, retires = 0;
      for (const nom of noms) {
        const l = parNom.get(nom.toLowerCase());
        if (!l) {
          await tx.$executeRawUnsafe(
            `INSERT INTO droits_abonnement (id_societe, nom, retire, maj) VALUES ($1, $2, false, $3::timestamp)`, cid, nom, ts(t));
          parNom.set(nom.toLowerCase(), { id: 0, nom, retire: false });
          ajoutes++;
        } else if (l.retire) {
          await tx.$executeRawUnsafe(`UPDATE droits_abonnement SET retire = false, maj = $1::timestamp WHERE id = $2`, ts(t), l.id);
          retablis++;
        }
      }
      for (const l of lignes.filter((x) => !x.retire && !voulus.has(x.nom.toLowerCase()))) {
        await tx.$executeRawUnsafe(`UPDATE droits_abonnement SET retire = true, maj = $1::timestamp WHERE id = $2`, ts(t), l.id);
        retires++;
      }
      return { droits: noms.length, permissions_ajoutees: ajoutees, droits_abonnement_ajoutes: ajoutes,
        droits_abonnement_retablis: retablis, droits_abonnement_retires: retires };
    }, { timeout: 120_000 });
  },
};

/** Step 6: the company's SuperAdmin role, linked to every subscribed right and to the functional permissions. */
export const etapeRoleSuperAdmin: Etape = {
  numero: 6,
  nom: "Rôle SuperAdmin",
  async executer(ctx) {
    const cid = companyId(ctx);
    const { noms } = await lireDroits(ctx);
    const t = maintenant();
    const template = societeExistante(ctx) ? null : await ctx.abonnement.$queryRawUnsafe<{ id: number }[]>(
      `SELECT min(id) AS id FROM roles WHERE lower(slug) = 'superadmin'`);
    return ctx.identite.$transaction(async (tx) => {
      let [role] = await tx.$queryRawUnsafe<{ id: string }[]>(
        `SELECT "Id"::text AS id FROM "AspNetRoles" WHERE "IdSociete" = $1 AND "NormalizedName" = 'SUPERADMIN' ORDER BY "Name" LIMIT 1`, cid);
      const roleCree = !role;
      if (!role) {
        role = { id: randomUUID() };
        await tx.$executeRawUnsafe(
          `INSERT INTO "AspNetRoles" ("Id", "Name", "NormalizedName", "Description", "IdSociete", "ConcurrencyStamp")
           VALUES ($1::uuid, 'SuperAdmin', 'SUPERADMIN', 'SuperAdmin', $2, $3)`, role.id, cid, randomUUID());
      }
      const perms = noms.length ? await tx.$queryRawUnsafe<{ n: string; id: string }[]>(
        `SELECT "Name" AS n, min("Id"::text) AS id FROM "Permissions"
          WHERE "IdSociete" = $1 AND "IsDeleted" = false AND "Name" = ANY($2::text[]) GROUP BY "Name"`, cid, noms) : [];
      const manquants = noms.filter((n) => !perms.some((p) => p.n === n));
      if (manquants.length)
        throw new EtapeRefusee(`${manquants.length} droit(s) abonné(s) sans permission de la société : l’étape 5 n’est pas complète.`);
      const fonctionnels = await tx.$queryRawUnsafe<{ id: string }[]>(
        `SELECT "Id"::text AS id FROM "Permissions" WHERE "IdSociete" IS NULL AND "IsDeleted" = false AND "Name" LIKE 'Fonction.%'`);
      const ids = [...new Set([...perms.map((p) => p.id), ...fonctionnels.map((f) => f.id)])];
      const liens = ids.length ? await tx.$executeRawUnsafe(
        `INSERT INTO "RolePermissions" ("RoleId", "PermissionId")
         SELECT $1::uuid, p::uuid FROM unnest($2::text[]) p
          WHERE NOT EXISTS (SELECT 1 FROM "RolePermissions" rp WHERE rp."RoleId" = $1::uuid AND rp."PermissionId" = p::uuid)`,
        role.id, ids) : 0;
      let provenance = false;
      if (template) {
        const [deja] = await tx.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM role_provenance WHERE role_id = $1::uuid`, role.id);
        if (Number(deja.n) === 0) {
          if (template[0]?.id == null) throw new EtapeRefusee("Modèle de rôle « superadmin » absent du catalogue Subscription (roles).");
          const hash = sha256([...new Set(noms.map((n) => n.toLowerCase()))].sort().join("\n"));
          await tx.$executeRawUnsafe(
            `INSERT INTO role_provenance (role_id, company_id, role_template_id, hash, lot, created_at, is_deleted)
             VALUES ($1::uuid, $2, $3, $4, $5::timestamp, $5::timestamp, false)`, role.id, cid, template[0].id, hash, ts(t));
          provenance = true;
        }
      }
      return { role_id: role.id, role_cree: roleCree, droits: perms.length, fonctionnels: fonctionnels.length,
        liens_ajoutes: liens, provenance_ecrite: provenance };
    }, { timeout: 120_000 });
  },
};
