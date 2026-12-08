import { PREFIXE_SOCIETE_EXISTANTE } from "./courses";
import { companyId, Contexte, Etape, EtapeRefusee, maintenant, ts } from "./contexte";
import { fin } from "./snapshot";

/** Step 1 path: an existing company was chosen at approval (D-37). */
export const societeExistante = (ctx: Contexte) =>
  ctx.course.etapes.find((e) => e.numero === 1)?.cleIdempotence?.startsWith(PREFIXE_SOCIETE_EXISTANTE) === true;

type SocieteLue = { id: number; raison_social: string; subscription_request_id: number | null };

export const etapeSociete: Etape = {
  numero: 1,
  nom: "Société",
  async executer(ctx) {
    const s = ctx.structure;
    const demandeId = ctx.demande.id;
    if (ctx.course.companyId != null && societeExistante(ctx)) {
      const id = ctx.course.companyId;
      const [soc] = await s.$queryRawUnsafe<SocieteLue[]>(
        `SELECT id, raison_social, subscription_request_id FROM companies WHERE id = $1 AND is_deleted IS NOT TRUE`, id);
      if (!soc) throw new EtapeRefusee(`Société ${id} introuvable (ou supprimée) dans Structure.`);
      if (soc.subscription_request_id != null && soc.subscription_request_id !== demandeId)
        throw new EtapeRefusee(`La société ${id} est déjà rattachée à la demande ${soc.subscription_request_id}.`);
      if (soc.subscription_request_id == null)
        await s.$executeRawUnsafe(`UPDATE companies SET subscription_request_id = $1 WHERE id = $2`, demandeId, id);
      return { company_id: id, existante: true };
    }
    let creee = false;
    let [soc] = await s.$queryRawUnsafe<SocieteLue[]>(
      `SELECT id, raison_social, subscription_request_id FROM companies WHERE subscription_request_id = $1 ORDER BY id LIMIT 1`,
      demandeId);
    if (!soc) {
      const raison = (ctx.snapshot.societe.raison_sociale?.trim() || ctx.demande.buyerCompanyTitle?.trim()) ?? "";
      if (!raison) throw new EtapeRefusee("Raison sociale absente du snapshot et de la demande.");
      [soc] = await s.$queryRawUnsafe<SocieteLue[]>(
        `INSERT INTO companies (raison_social, parent_id, statue, subscription_request_id, created_at, is_deleted)
         VALUES ($1, NULL, 'Active'::companies_statues, $2, $3::timestamp, false)
         RETURNING id, raison_social, subscription_request_id`,
        raison, demandeId, ts(maintenant()));
      creee = true;
    }
    if (ctx.course.companyId !== soc.id) {
      ctx.course.companyId = soc.id;
      await ctx.courses.sauver(ctx.course);
    }
    return { company_id: soc.id, existante: false, creee };
  },
};

export const etapeAbonnement: Etape = {
  numero: 2,
  nom: "Abonnement et droits",
  async executer(ctx) {
    const db = ctx.abonnement;
    const cid = companyId(ctx);
    const snap = ctx.snapshot;
    const t = maintenant();
    let sub = await db.subscription.findFirst({ where: { subscriptionRequestId: ctx.demande.id }, select: { id: true } });
    if (!sub) {
      const autre = await db.subscription.findFirst({ where: { companyId: cid }, select: { id: true } });
      if (autre) throw new EtapeRefusee(`La société ${cid} a déjà un abonnement (${autre.id}).`);
      const total = snap.prix.total ?? ctx.demande.prixTotal;
      if (total == null) throw new EtapeRefusee("Demande sur devis sans total : saisissez le total à l’approbation.");
      const titre = snap.package_id != null
        ? (await db.package.findUnique({ where: { id: snap.package_id }, select: { titre: true } }))?.titre ?? `Package ${snap.package_id}`
        : "Sélection sur mesure";
      const [soc] = await ctx.structure.$queryRawUnsafe<{ raison_social: string }[]>(
        `SELECT raison_social FROM companies WHERE id = $1`, cid);
      const d = new Date(ctx.course.debut);
      const debut = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      sub = await db.subscription.create({
        data: {
          subscriptionRequestId: ctx.demande.id,
          packTitle: titre,
          packageId: snap.package_id ?? null,
          duree: snap.duree,
          prixAnnuel: snap.prix.prix_annuel ?? null,
          prixTotal: total,
          totalPrice: total,
          superAdminId: "00000000-0000-0000-0000-000000000000",
          superAdminEmail: snap.societe.admin_email ?? ctx.demande.buyerEmail,
          superAdminPhone: snap.societe.admin_telephone ?? null,
          companyId: cid,
          companyTitle: soc?.raison_social ?? snap.societe.raison_sociale ?? "",
          startAt: debut,
          endAt: fin(debut, snap.duree),
          isPromo: false,
          totalPricePromo: 0,
          isAutoSubscription: false,
          createdAt: t,
        },
        select: { id: true },
      });
    }
    const subId = sub.id;
    const deja = new Set((await db.subscriptionEntitlement.findMany({ where: { subscriptionId: subId }, select: { functionId: true } })).map((e) => e.functionId));
    const nouvelles = [...new Map(snap.resolu.functions.map((f) => [f.function_id, f])).values()].filter((f) => !deja.has(f.function_id));
    if (nouvelles.length)
      await db.subscriptionEntitlement.createMany({
        data: nouvelles.map((f) => ({ subscriptionId: subId, moduleId: f.module_id, functionId: f.function_id, source: f.source, createdAt: t })),
      });
    nouvelles.forEach((f) => deja.add(f.function_id));
    let exclusions = 0;
    if (snap.forme === "package" && snap.modules_exclus?.length) {
      const dejaX = new Set((await db.subscriptionExclusion.findMany({ where: { subscriptionId: subId }, select: { moduleId: true } })).map((x) => x.moduleId));
      const neufs = [...new Set(snap.modules_exclus)].filter((m) => !dejaX.has(m));
      if (neufs.length) await db.subscriptionExclusion.createMany({ data: neufs.map((m) => ({ subscriptionId: subId, moduleId: m, createdAt: t })) });
      exclusions = neufs.length;
    }
    if (ctx.course.subscriptionId !== subId) {
      ctx.course.subscriptionId = subId;
      await ctx.courses.sauver(ctx.course);
    }
    return { subscription_id: subId, fonctions: deja.size, fonctions_ajoutees: nouvelles.length, exclusions_ajoutees: exclusions };
  },
};
