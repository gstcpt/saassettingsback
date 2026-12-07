import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import Redis from "ioredis";
import { REDIS } from "../redis/redis.module";
import { IdentityPrisma } from "../prisma/prisma.services";
import { ParametresService } from "../parametres/parametres.service";
import { JetonService, UtilisateurConsole } from "./jeton.service";
import { verifierMotDePasse } from "./mot-de-passe";
import { estRoleConsole } from "./roles";

const REFUS = "Identifiant ou mot de passe incorrect.";
const PREFIXE_ECHECS = "console:echecs:";
const PREFIXE_RENOUVELLEMENT = "console:refresh:";

export interface Session {
  jetonAcces: string;
  expireDans: number;
  jetonRenouvellement: string;
  utilisateur: UtilisateurConsole;
}

type UtilisateurIdentity = {
  id: string;
  userName: string | null;
  email: string | null;
  passwordHash: string | null;
  isActive: boolean;
  lockoutEnabled: boolean;
  lockoutEnd: Date | null;
  firstName: string | null;
  lastName: string | null;
  roles: { role: { name: string | null } }[];
};

/** Console sign-in. Identitydb is read only; lockout counter and refresh tokens live in Redis. */
@Injectable()
export class AuthService {
  constructor(
    private readonly identity: IdentityPrisma,
    private readonly parametres: ParametresService,
    private readonly jetons: JetonService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async connexion(identifiant: string, motDePasse: string): Promise<Session> {
    const cle = identifiant.trim().toUpperCase();
    const cleEchecs = PREFIXE_ECHECS + cle;
    const max = await this.parametres.entier("auth.tentatives_max", 5);
    const blocage = await this.parametres.entier("auth.duree_blocage_s", 900);

    const echecs = Number.parseInt((await this.redis.get(cleEchecs)) ?? "0", 10) || 0;
    if (max > 0 && echecs >= max) throw new UnauthorizedException("Trop de tentatives. Réessayez plus tard.");

    const u = (await this.identity.aspNetUser.findFirst({
      where: { OR: [{ normalizedUserName: cle }, { normalizedEmail: cle }] },
      include: { roles: { include: { role: true } } },
    })) as UtilisateurIdentity | null;

    const valide =
      !!u &&
      this.utilisable(u) &&
      !!u.passwordHash &&
      (await verifierMotDePasse(u.passwordHash, motDePasse).catch(() => false));

    if (!valide || !u) {
      const n = await this.redis.incr(cleEchecs);
      if (n === 1) await this.redis.expire(cleEchecs, blocage);
      throw new UnauthorizedException(REFUS);
    }

    await this.redis.del(cleEchecs);
    return this.ouvrir(this.versConsole(u));
  }

  async renouveler(jeton: string): Promise<Session> {
    const id = await this.redis.getdel(PREFIXE_RENOUVELLEMENT + jeton);
    if (!id) throw new UnauthorizedException("Session expirée ou invalide.");
    const u = (await this.identity.aspNetUser.findUnique({
      where: { id },
      include: { roles: { include: { role: true } } },
    })) as UtilisateurIdentity | null;
    if (!u || !this.utilisable(u)) throw new UnauthorizedException("Session expirée ou invalide.");
    return this.ouvrir(this.versConsole(u));
  }

  async deconnexion(jeton?: string): Promise<void> {
    if (jeton) await this.redis.del(PREFIXE_RENOUVELLEMENT + jeton);
  }

  private utilisable(u: UtilisateurIdentity): boolean {
    if (u.isActive === false) return false;
    if (u.lockoutEnabled && u.lockoutEnd && u.lockoutEnd.getTime() > Date.now()) return false;
    return u.roles.some((r) => estRoleConsole(r.role.name));
  }

  private versConsole(u: UtilisateurIdentity): UtilisateurConsole {
    const nomComplet = [u.firstName, u.lastName].filter((s) => s && s.trim()).join(" ").trim();
    return {
      id: u.id,
      nom: nomComplet || u.userName || u.email || u.id,
      email: u.email,
      roles: u.roles.map((r) => r.role.name ?? "").filter((n) => n.length > 0),
    };
  }

  private async ouvrir(u: UtilisateurConsole): Promise<Session> {
    const { jeton, expireDans } = await this.jetons.emettre(u);
    const renouvellement = randomBytes(48).toString("base64url");
    const duree = await this.parametres.entier("auth.duree_jeton_renouvellement_s", 28800);
    await this.redis.set(PREFIXE_RENOUVELLEMENT + renouvellement, u.id, "EX", duree);
    return { jetonAcces: jeton, expireDans, jetonRenouvellement: renouvellement, utilisateur: u };
  }
}
