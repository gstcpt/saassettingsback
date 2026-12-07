import { pbkdf2Sync, timingSafeEqual } from "node:crypto";
import { compare } from "bcryptjs";

// Port of AxiaERP MotDePasseHasher: bcrypt ("$2…") or ASP.NET Core Identity (V2 / V3). Verification only — the console never writes passwords.

const PRF = ["sha1", "sha256", "sha512"] as const;

export async function verifierMotDePasse(hash: string | null | undefined, motDePasse: string): Promise<boolean> {
  if (!hash || !motDePasse) return false;
  if (hash.startsWith("$2")) {
    try {
      return await compare(motDePasse, hash);
    } catch {
      return false;
    }
  }
  return verifierIdentity(hash, motDePasse);
}

function verifierIdentity(hash: string, motDePasse: string): boolean {
  let octets: Buffer;
  try {
    octets = Buffer.from(hash, "base64");
  } catch {
    return false;
  }
  if (octets.length === 0) return false;

  if (octets[0] === 0x00) {
    // V2: PBKDF2-HMAC-SHA1, 1000 iterations, 16-byte salt, 32-byte subkey.
    if (octets.length !== 1 + 16 + 32) return false;
    const sel = octets.subarray(1, 17);
    const attendu = octets.subarray(17);
    return egal(pbkdf2Sync(motDePasse, sel, 1000, 32, "sha1"), attendu);
  }

  if (octets[0] === 0x01) {
    if (octets.length < 13) return false;
    const prf = PRF[octets.readUInt32BE(1)];
    const iterations = octets.readUInt32BE(5);
    const longueurSel = octets.readUInt32BE(9);
    if (!prf || iterations < 1 || longueurSel < 16 || octets.length < 13 + longueurSel + 16) return false;
    const sel = octets.subarray(13, 13 + longueurSel);
    const attendu = octets.subarray(13 + longueurSel);
    return egal(pbkdf2Sync(motDePasse, sel, iterations, attendu.length, prf), attendu);
  }

  return false;
}

function egal(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}
