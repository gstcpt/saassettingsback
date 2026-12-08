import { ConflictException, NotFoundException } from "@nestjs/common";

/** Maps Prisma known errors to HTTP errors (unique, FK, not found). */
export function traduire(e: unknown): never {
  const code = (e as { code?: string })?.code;
  if (code === "P2002") throw new ConflictException("Valeur déjà utilisée (contrainte d'unicité).");
  if (code === "P2003") throw new ConflictException("Référence invalide ou élément encore utilisé.");
  if (code === "P2025") throw new NotFoundException("Élément introuvable.");
  throw e;
}

/** Keeps only defined keys (PATCH semantics). */
export function definis<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Minimal shape of a Prisma model delegate (all generated delegates satisfy it). */
export interface Delegue {
  findMany(args?: any): Promise<unknown[]>;
  findFirst(args?: any): Promise<unknown>;
  count(args?: any): Promise<number>;
  create(args: any): Promise<unknown>;
  update(args: any): Promise<unknown>;
  delete(args: any): Promise<unknown>;
}

export interface OptionsCrud {
  /** Prisma field name of the primary key (e.g. "id"). */
  cle: string;
  /** Prisma field names searched by `q` (contains, case-insensitive). */
  recherche?: string[];
  /** Audit columns createdAt/by, updatedAt/by, deletedAt/by, isDeleted, isUpdated. */
  audit?: boolean;
  /** isDeleted without the full audit set. */
  suppressionLogique?: boolean;
  tri?: Record<string, "asc" | "desc">;
  inclure?: Record<string, unknown>;
  /** Fields never returned (secrets, connection strings). */
  omettre?: string[];
}
