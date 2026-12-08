import type { Contexte } from "./contexte";

export interface Droits {
  /** Distinct permission slugs of the run, case-insensitive, in first-seen order. */
  noms: string[];
  /** Slug (lower case) → title and solution of its first permission. */
  infos: Map<string, { title: string; solution: string | null }>;
}

/** Rights the snapshot entitles: the slugs of the permissions of each resolved function (API ones only). */
export async function lireDroits(ctx: Pick<Contexte, "abonnement" | "snapshot">): Promise<Droits> {
  const fonctions = [...new Set(ctx.snapshot.resolu.functions.map((f) => f.function_id))];
  const rows = fonctions.length
    ? await ctx.abonnement.$queryRawUnsafe<{ function_id: number; slug: string; title: string; solution: string | null }[]>(
        `SELECT fp.function_id, p.slug, p.title, p.solution
           FROM functions_permissions fp JOIN permissions p ON p.id = fp.permission_id
          WHERE fp.function_id = ANY($1::int[]) AND p.api_method IS NOT NULL AND p.api_method <> 'ALL'
            AND fp.is_deleted IS NOT TRUE AND p.is_deleted IS NOT TRUE
          ORDER BY fp.function_id, p.id`, fonctions)
    : [];
  const noms: string[] = [];
  const infos = new Map<string, { title: string; solution: string | null }>();
  for (const f of fonctions)
    for (const r of rows.filter((x) => x.function_id === f)) {
      const k = r.slug.toLowerCase();
      if (infos.has(k)) continue;
      infos.set(k, { title: r.title, solution: r.solution });
      noms.push(r.slug);
    }
  return { noms, infos };
}
