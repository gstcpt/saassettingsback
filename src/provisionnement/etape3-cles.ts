import type { Contexte } from "./contexte";
import { ts } from "./contexte";

type Maitre = { id: number; key: string; valueType: string; slug: string; nature: string };
type ValeurMaitre = { id: number; keyId: number; value: string; isDefault: boolean; code: string };
export type CleS = { id: number; settings_key_id: number | null; est_copie: boolean; slug: string; nature: string };

/**
 * Copies the master keys into the global Structure catalogue (companies_settings_keys / _values).
 * One transaction holding advisory lock 842114 covers read + create: two runs never create the same key.
 */
export function copierClesMaitres(ctx: Pick<Contexte, "structure">, maitres: Maitre[], valeurs: ValeurMaitre[], t: Date) {
  return ctx.structure.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(842114)`);
    const cles = await tx.$queryRawUnsafe<CleS[]>(
      `SELECT id, settings_key_id, est_copie, slug, nature FROM companies_settings_keys WHERE is_deleted IS NOT TRUE ORDER BY id`);
    const pris = new Set(cles.map((k) => k.slug));
    const cleParMaitre = new Map<number, CleS>();
    let clesCreees = 0;
    for (const m of maitres) {
      let k = cles.find((x) => x.settings_key_id === m.id && !x.est_copie);
      if (!k) {
        const slug = pris.has(m.slug) ? `${m.slug}_${m.id}` : m.slug;
        const nature = m.nature?.trim() ? m.nature : "preference";
        [k] = await tx.$queryRawUnsafe<CleS[]>(
          `INSERT INTO companies_settings_keys (settings_key_id, est_copie, subscriptions_settings_key_id, key, value_type, slug, nature, created_at, is_deleted)
           VALUES ($1, false, NULL, $2, $3, $4, $5, $6::timestamp, false) RETURNING id, settings_key_id, est_copie, slug, nature`,
          m.id, m.key, m.valueType, slug, nature, ts(t));
        for (const v of valeurs.filter((x) => x.keyId === m.id).sort((a, b) => a.id - b.id))
          await tx.$executeRawUnsafe(
            `INSERT INTO companies_settings_keys_values (companies_settings_key_id, value, is_default, code, obsolete, company_id, created_at, is_deleted)
             VALUES ($1, $2, $3, $4, false, NULL, $5::timestamp, false)`,
            k.id, v.value, v.isDefault, v.code, ts(t));
        pris.add(slug);
        clesCreees++;
      }
      cleParMaitre.set(m.id, k);
    }
    return { cleParMaitre, clesCreees };
  }, { timeout: 120_000 });
}
