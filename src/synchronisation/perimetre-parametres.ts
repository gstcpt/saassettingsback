import { etapeParametres, decider, maitresEtValeurs, references } from "../provisionnement/etape3";
import { choix as lireChoix } from "../provisionnement/snapshot";
import { action, ActionSync, AJOUT, DIVERGENT, ecrit, INFO, MAJ, PERIMETRES } from "./actions";
import type { ContexteSync, PerimetreSync } from "./contexte-sync";

type CleS = { id: number; settings_key_id: number | null; est_copie: boolean; nature: string | null };
type ValS = { id: number; companies_settings_key_id: number; company_id: number | null; code: string | null; is_default: boolean };
type Lien = { id: number; companies_settings_key_id: number; selected_value_id: number | null };

/**
 * Perimeter `parametres` (port of PerimetreParametres). Same rules as saga step 3, whose code applies the run (idempotent):
 * master key without Structure key → added; key without company link → added; « preference » link without a valid value → set
 * (snapshot choice, else master default, else group default); a valid value different from that target = the company's
 * choice → divergent, kept; subscriptions_settings row missing → added (no copy-tier key: reported, not written).
 */
export const perimetreParametres: PerimetreSync = {
  nom: PERIMETRES.parametres,
  async traiter(ctx: ContexteSync): Promise<ActionSync[]> {
    const nom = PERIMETRES.parametres;
    const actions: ActionSync[] = [];
    const cid = ctx.companyId;
    const choix = lireChoix(ctx.snapshot);
    const { maitres, valeurs: valeursMaitres } = await maitresEtValeurs(ctx);
    const ids = maitres.map((m) => m.id);
    const s = ctx.structure;
    const clesStructure = await s.$queryRawUnsafe<CleS[]>(
      `SELECT id, settings_key_id, est_copie, nature FROM companies_settings_keys WHERE is_deleted IS NOT TRUE ORDER BY id`);
    const valeursS = await s.$queryRawUnsafe<ValS[]>(
      `SELECT id, companies_settings_key_id, company_id, code, is_default FROM companies_settings_keys_values
        WHERE is_deleted IS NOT TRUE AND obsolete = false AND (company_id IS NULL OR company_id = $1)`, cid);
    const liens = await s.$queryRawUnsafe<Lien[]>(
      `SELECT id, companies_settings_key_id, selected_value_id FROM companies_settings WHERE company_id = $1 AND is_deleted IS NOT TRUE`, cid);
    const minId = (l: ValS[]) => (l.length ? Math.min(...l.map((v) => v.id)) : null);

    for (const m of maitres) {
      const cle = `cle:${m.id}`;
      const csk = clesStructure.find((k) => k.settings_key_id === m.id && !k.est_copie);
      if (!csk) {
        actions.push(action(nom, "companies_settings_keys", cle, AJOUT, m.slug), action(nom, "companies_settings", cle, AJOUT, m.slug));
        continue;
      }
      const lien = liens.find((l) => l.companies_settings_key_id === csk.id);
      if (!lien) {
        actions.push(action(nom, "companies_settings", cle, AJOUT, m.slug));
        continue;
      }
      if (csk.nature !== "preference") continue;
      const valides = valeursS.filter((v) => v.companies_settings_key_id === csk.id);
      const codeDe = (idv: number | null | undefined) =>
        idv == null ? null : valeursMaitres.find((v) => v.id === idv && v.keyId === m.id)?.code ?? null;
      const parCode = (code: string | null) => (code == null ? null : minId(valides.filter((v) => v.company_id == null && v.code === code)));
      const cible = parCode(codeDe(choix.get(m.id))) ?? parCode(codeDe(m.valeurDefautId))
        ?? minId(valides.filter((v) => v.company_id == null && v.is_default));
      if (cible == null) continue;
      if (lien.selected_value_id == null || !valides.some((v) => v.id === lien.selected_value_id))
        actions.push(action(nom, "companies_settings", cle, MAJ, `${m.slug} : valeur ${cible}`));
      else if (lien.selected_value_id !== cible)
        actions.push(action(nom, "companies_settings", cle, DIVERGENT, `${m.slug} : choix de la société (${lien.selected_value_id}) conservé`));
    }

    // subscriptions_settings: exactly step 3's rule (decider), read as step 3 reads it, so the diff is what the run writes.
    const { settingParCle, copieParCle } = await references(ctx, ids);
    const existants = await ctx.abonnement.subscriptionSetting.findMany({
      where: { subscriptionId: ctx.abonne.id }, select: { id: true, settingsId: true, settingsKeysValueId: true } });
    for (const m of maitres) {
      const d = decider(m.id, settingParCle, copieParCle, choix,
        (vc) => valeursMaitres.some((v) => v.id === vc && v.keyId === m.id), existants);
      const cle = `cle:${m.id}`;
      if (d.decision === "SansCopie")
        actions.push(action(nom, "subscriptions_settings", cle, INFO, `${m.slug} : pas de ligne settings ou de clé de copie, rien écrit.`));
      else if (d.decision === "Ajout") actions.push(action(nom, "subscriptions_settings", cle, AJOUT, m.slug));
      else if (d.decision === "Maj") actions.push(action(nom, "subscriptions_settings", cle, MAJ, `${m.slug} : valeur ${d.valeur}`));
    }

    if (ctx.appliquer && actions.some(ecrit)) await etapeParametres.executer(ctx.pourEtape(await ctx.fonctions()));
    return actions;
  },
};
