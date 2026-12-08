import { randomUUID } from "node:crypto";
import { companyId, Etape, EtapeRefusee, maintenant, resultat, subscriptionId, ts } from "./contexte";
import { societeExistante } from "./etapes1-2";
import { definirMotDePasse, genererMotDePasse } from "./secrets";

type User = { id: string; email: string | null; id_societe: number | null; sans_mdp: boolean };
const COLS = `"Id"::text AS id, "Email" AS email, "IdSociete" AS id_societe, ("PasswordHash" IS NULL) AS sans_mdp`;

/** Step 7: the super administrator account (locked, no password until step 8), its role and its Structure assignment. */
export const etapeCompteSuperAdmin: Etape = {
  numero: 7,
  nom: "Compte super administrateur",
  async executer(ctx) {
    const cid = companyId(ctx);
    const id = ctx.identite;
    const [role] = await id.$queryRawUnsafe<{ id: string }[]>(
      `SELECT "Id"::text AS id FROM "AspNetRoles" WHERE "IdSociete" = $1 AND "NormalizedName" = 'SUPERADMIN' ORDER BY "Name" LIMIT 1`, cid);
    if (!role) throw new EtapeRefusee("Rôle SuperAdmin de la société absent : l’étape 6 n’est pas faite.");
    const existante = societeExistante(ctx);
    let user: User | undefined;
    if (existante)
      [user] = await id.$queryRawUnsafe<User[]>(
        `SELECT ${COLS} FROM "AspNetUsers" u WHERE "IdSociete" = $1
           AND EXISTS (SELECT 1 FROM "AspNetUserRoles" ur WHERE ur."UserId" = u."Id" AND ur."RoleId" = $2::uuid)
         ORDER BY "CreatedAtUtc" LIMIT 1`, cid, role.id);
    let creeMaintenant = false;
    if (!user) {
      const email = ctx.snapshot.societe.admin_email?.trim();
      if (!email) throw new EtapeRefusee("Courriel du super administrateur absent du snapshot.");
      const norm = email.toUpperCase();
      [user] = await id.$queryRawUnsafe<User[]>(
        `SELECT ${COLS} FROM "AspNetUsers" WHERE "NormalizedEmail" = $1 OR "NormalizedUserName" = $1 LIMIT 1`, norm);
      if (user && user.id_societe !== cid)
        throw new EtapeRefusee(`Le courriel ${email} appartient déjà à un compte d’une autre société.`);
      if (!user) {
        const tel = ctx.snapshot.societe.admin_telephone?.trim() || null;
        user = { id: randomUUID(), email, id_societe: cid, sans_mdp: true };
        await id.$executeRawUnsafe(
          `INSERT INTO "AspNetUsers" ("Id", "FirstName", "LastName", "IsActive", "CreatedAtUtc", "UserName", "NormalizedUserName",
             "Email", "NormalizedEmail", "EmailConfirmed", "PhoneNumber", "PhoneNumberConfirmed", "TwoFactorEnabled",
             "LockoutEnabled", "LockoutEnd", "AccessFailedCount", "IdSociete", "PasswordHash", "SecurityStamp", "ConcurrencyStamp",
             "IsKiosque", "MustChangePassword")
           VALUES ($1::uuid, $2, $2, true, $3::timestamptz, $2, $4, $2, $4, true, $5, $6, false,
             true, '9999-12-31T00:00:00Z'::timestamptz, 0, $7, NULL, $8, $9, false, false)`,
          user.id, email, maintenant().toISOString(), norm, tel, tel != null, cid, randomUUID(), randomUUID());
        creeMaintenant = true;
      }
    }
    const creeParSaga = creeMaintenant || (!existante && user.sans_mdp);
    await id.$executeRawUnsafe(
      `INSERT INTO "AspNetUserRoles" ("UserId", "RoleId") SELECT $1::uuid, $2::uuid
        WHERE NOT EXISTS (SELECT 1 FROM "AspNetUserRoles" WHERE "UserId" = $1::uuid AND "RoleId" = $2::uuid)`, user.id, role.id);
    const affectation = (await ctx.structure.$executeRawUnsafe(
      `INSERT INTO "SouchesUsers" ("Id_User", "Id_Societe", "Createur", "Creation") SELECT $1, $2, 'SAGA', $3::timestamp
        WHERE NOT EXISTS (SELECT 1 FROM "SouchesUsers" WHERE "Id_User" = $1 AND "Id_Societe" = $2)`,
      user.id, String(cid), ts(maintenant()))) > 0;
    return { user_id: user.id, email: user.email, cree_par_saga: creeParSaga, existant: !creeMaintenant, souches_user_ajoute: affectation };
  },
};

/** Step 8: password of an account the saga created (returned once), subscription linked to its super administrator. */
export const etapeActivation: Etape = {
  numero: 8,
  nom: "Activation",
  async executer(ctx) {
    const r7 = resultat<{ user_id: string; cree_par_saga?: boolean }>(ctx, 7);
    if (!r7) throw new EtapeRefusee("Résultat de l’étape 7 absent.");
    const [user] = await ctx.identite.$queryRawUnsafe<{ id: string; email: string | null }[]>(
      `SELECT "Id"::text AS id, "Email" AS email FROM "AspNetUsers" WHERE "Id" = $1::uuid`, r7.user_id);
    if (!user) throw new EtapeRefusee(`Compte ${r7.user_id} introuvable dans Identitydb.`);
    const creeParSaga = r7.cree_par_saga === true;
    if (creeParSaga) {
      const mdp = genererMotDePasse();
      await definirMotDePasse(ctx.identite, user.id, mdp);
      ctx.motDePasseGenere = mdp;
    }
    const subId = subscriptionId(ctx);
    const sub = await ctx.abonnement.subscription.findUniqueOrThrow({ where: { id: subId }, select: { superAdminEmail: true } });
    await ctx.abonnement.subscription.update({
      where: { id: subId },
      data: { superAdminId: user.id, superAdminEmail: user.email ?? sub.superAdminEmail, isUpdated: true, updatedAt: maintenant() },
    });
    return { user_id: user.id, mot_de_passe_defini: creeParSaga };
  },
};
