import { companyId, Contexte, Etape, maintenant, subscriptionId, ts } from "./contexte";
import { copierClesMaitres } from "./etape3-cles";
import { choix as lireChoix } from "./snapshot";

type Maitre = { id: number; key: string; valueType: string; slug: string; nature: string; valeurDefautId: number | null };
type ValeurMaitre = { id: number; keyId: number; value: string; isDefault: boolean; code: string };
type CleS = { id: number; settings_key_id: number | null; est_copie: boolean; slug: string; nature: string };
type ValS = { id: number; companies_settings_key_id: number; company_id: number | null; code: string; is_default: boolean };
type Existant = { id: number; settingsId: number; settingsKeysValueId: number | null };

/** Shared with the parametres sync: decides the Subscription-side row of one master key. */
export function decider(maitreId: number, settingParCle: Map<number, number>, copieParCle: Map<number, number>,
  choix: Map<number, number>, valeurDeLaCle: (v: number) => boolean, existants: Existant[]) {
  const settingId = settingParCle.get(maitreId);
  const copieId = copieParCle.get(maitreId);
  if (settingId == null || copieId == null) return { decision: "SansCopie" as const, settingId: 0, copieId: 0, valeur: null };
  const vc = choix.get(maitreId);
  const valeur = vc != null && valeurDeLaCle(vc) ? vc : null;
  const ligne = existants.find((e) => e.settingsId === settingId);
  if (!ligne) return { decision: "Ajout" as const, settingId, copieId, valeur };
  if (ligne.settingsKeysValueId == null && valeur != null) return { decision: "Maj" as const, settingId, copieId, valeur };
  return { decision: "Rien" as const, settingId, copieId, valeur };
}

/** settings.id and subscriptions_settings_keys.id (minimum) per master key. */
export async function references(ctx: Pick<Contexte, "abonnement">, ids: number[]) {
  const settings = await ctx.abonnement.setting.findMany({ where: { settingsKeyId: { in: ids } }, select: { id: true, settingsKeyId: true } });
  const copies = await ctx.abonnement.subscriptionSettingsKey.findMany({ where: { settingsKeyId: { in: ids } }, select: { id: true, settingsKeyId: true } });
  const min = (rows: { id: number; settingsKeyId: number }[]) => {
    const m = new Map<number, number>();
    for (const r of rows) m.set(r.settingsKeyId, Math.min(m.get(r.settingsKeyId) ?? r.id, r.id));
    return m;
  };
  return { settingParCle: min(settings), copieParCle: min(copies) };
}

/** Master keys and their live values (Subscription catalogue). */
export async function maitresEtValeurs(ctx: Pick<Contexte, "abonnement">) {
  const maitres = (await ctx.abonnement.settingsKey.findMany({
    orderBy: { id: "asc" },
    select: { id: true, key: true, valueType: true, slug: true, nature: true, valeurDefautId: true },
  })) as Maitre[];
  const valeurs: ValeurMaitre[] = (await ctx.abonnement.settingsKeysValue.findMany({
    where: { settingsKeyId: { in: maitres.map((m) => m.id) }, obsolete: false },
    select: { id: true, settingsKeyId: true, value: true, isDefault: true, code: true },
  })).map((v) => ({ id: v.id, keyId: v.settingsKeyId!, value: v.value, isDefault: v.isDefault, code: v.code }));
  return { maitres, valeurs };
}

export const etapeParametres: Etape = {
  numero: 3,
  nom: "Paramètres",
  async executer(ctx) {
    const cid = companyId(ctx);
    const subId = subscriptionId(ctx);
    const choix = lireChoix(ctx.snapshot);
    const t = maintenant();
    const { maitres, valeurs: valeursMaitres } = await maitresEtValeurs(ctx);
    const ids = maitres.map((m) => m.id);
    const { cleParMaitre, clesCreees } = await copierClesMaitres(ctx, maitres, valeursMaitres, t);

    // Company links (companies_settings).
    const s = ctx.structure;
    const valeursS = await s.$queryRawUnsafe<ValS[]>(
      `SELECT id, companies_settings_key_id, company_id, code, is_default FROM companies_settings_keys_values
       WHERE is_deleted IS NOT TRUE AND obsolete = false AND (company_id IS NULL OR company_id = $1)`, cid);
    const liens = await s.$queryRawUnsafe<{ id: number; companies_settings_key_id: number; selected_value_id: number | null }[]>(
      `SELECT id, companies_settings_key_id, selected_value_id FROM companies_settings WHERE company_id = $1 AND is_deleted IS NOT TRUE`, cid);
    let liensCrees = 0;
    let valeursPosees = 0;
    const minId = (l: ValS[]) => (l.length ? Math.min(...l.map((v) => v.id)) : null);
    for (const m of maitres) {
      const k = cleParMaitre.get(m.id)!;
      const valides = valeursS.filter((v) => v.companies_settings_key_id === k.id);
      let cible: number | null = null;
      if (k.nature === "preference") {
        const codeDe = (idv: number | null | undefined) =>
          idv == null ? null : valeursMaitres.find((v) => v.id === idv && v.keyId === m.id)?.code ?? null;
        const parCode = (code: string | null) =>
          code == null ? null : minId(valides.filter((v) => v.company_id == null && v.code === code));
        cible = parCode(codeDe(choix.get(m.id))) ?? parCode(codeDe(m.valeurDefautId))
          ?? minId(valides.filter((v) => v.company_id == null && v.is_default));
      }
      const lien = liens.find((l) => l.companies_settings_key_id === k.id);
      if (!lien) {
        const [n] = await s.$queryRawUnsafe<{ id: number }[]>(
          `INSERT INTO companies_settings (company_id, companies_settings_key_id, subscriptions_settings_id, selected_value_id, created_at, is_deleted)
           VALUES ($1, $2, NULL, $3, $4::timestamp, false) RETURNING id`, cid, k.id, cible, ts(t));
        liens.push({ id: n.id, companies_settings_key_id: k.id, selected_value_id: cible });
        liensCrees++;
      } else if (cible != null && (lien.selected_value_id == null || !valides.some((v) => v.id === lien.selected_value_id))) {
        await s.$executeRawUnsafe(
          `UPDATE companies_settings SET selected_value_id = $1, is_updated = true, updated_at = $2::timestamp WHERE id = $3`,
          cible, ts(t), lien.id);
        lien.selected_value_id = cible;
        valeursPosees++;
      }
    }

    // Subscription side (rule shared with the parametres sync).
    const { settingParCle, copieParCle } = await references(ctx, ids);
    const existants: Existant[] = await ctx.abonnement.subscriptionSetting.findMany({
      where: { subscriptionId: subId }, select: { id: true, settingsId: true, settingsKeysValueId: true },
    });
    const sansCopie: number[] = [];
    let lignes = 0;
    for (const m of maitres) {
      const d = decider(m.id, settingParCle, copieParCle, choix,
        (vc) => valeursMaitres.some((v) => v.id === vc && v.keyId === m.id), existants);
      if (d.decision === "SansCopie") sansCopie.push(m.id);
      else if (d.decision === "Ajout") {
        existants.push(await ctx.abonnement.subscriptionSetting.create({
          data: { subscriptionId: subId, settingsId: d.settingId, subscriptionsSettingsKeyId: d.copieId,
            settingsKeysValueId: d.valeur, createdAt: t, isDeleted: false },
          select: { id: true, settingsId: true, settingsKeysValueId: true },
        }));
        lignes++;
      } else if (d.decision === "Maj") {
        const e = existants.find((x) => x.settingsId === d.settingId)!;
        await ctx.abonnement.subscriptionSetting.update({
          where: { id: e.id }, data: { settingsKeysValueId: d.valeur, isUpdated: true, updatedAt: t } });
        e.settingsKeysValueId = d.valeur;
      }
    }
    return { cles_maitres: maitres.length, cles_structure_creees: clesCreees, liens_crees: liensCrees,
      valeurs_posees: valeursPosees, lignes_abonnement: lignes, cles_sans_copie: sansCopie };
  },
};
