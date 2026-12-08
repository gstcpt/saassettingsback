import { pbkdf2Sync, randomBytes, randomInt, randomUUID } from "node:crypto";
import type { IdentityPrisma } from "../prisma/prisma.services";

const MAJ = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const MIN = "abcdefghijkmnopqrstuvwxyz";
const CHI = "23456789";
const SYM = "!@#$%*-_+?";

/** 16 characters, at least one of each class, crypto random, shuffled. Never stored nor logged. */
export function genererMotDePasse(longueur = 16): string {
  const tous = MAJ + MIN + CHI + SYM;
  const c = [MAJ, MIN, CHI, SYM].map((s) => s[randomInt(s.length)]);
  while (c.length < longueur) c.push(tous[randomInt(tous.length)]);
  for (let i = c.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [c[i], c[j]] = [c[j], c[i]];
  }
  return c.join("");
}

/** ASP.NET Core Identity V3 hash (PBKDF2-HMAC-SHA512, 100 000 iterations), as PasswordHasher writes it. */
export function hacherIdentityV3(motDePasse: string): string {
  const sel = randomBytes(16);
  const sous = pbkdf2Sync(motDePasse, sel, 100_000, 32, "sha512");
  const entete = Buffer.alloc(13);
  entete.writeUInt8(0x01, 0);
  entete.writeUInt32BE(2, 1); // KeyDerivationPrf.HMACSHA512
  entete.writeUInt32BE(100_000, 5);
  entete.writeUInt32BE(16, 9);
  return Buffer.concat([entete, sel, sous]).toString("base64");
}

/** Sets a new password: new stamps (old sessions invalid), unlocked, active. */
export async function definirMotDePasse(identite: IdentityPrisma, userId: string, motDePasse: string) {
  await identite.$executeRawUnsafe(
    `UPDATE "AspNetUsers" SET "PasswordHash" = $1, "SecurityStamp" = $2, "ConcurrencyStamp" = $3,
            "LockoutEnd" = NULL, "AccessFailedCount" = 0, "IsActive" = true WHERE "Id" = $4::uuid`,
    hacherIdentityV3(motDePasse), randomUUID(), randomUUID(), userId);
}
