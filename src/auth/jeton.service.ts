import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ParametresService } from "../parametres/parametres.service";

export interface UtilisateurConsole {
  id: string;
  nom: string;
  email: string | null;
  roles: string[];
}

interface ChargeJeton {
  sub: string;
  nom: string;
  email: string | null;
  roles: string[];
}

/** Issues and checks the console's own access tokens (HS256, own issuer and audience). */
@Injectable()
export class JetonService {
  constructor(
    private readonly jwt: JwtService,
    private readonly parametres: ParametresService,
  ) {}

  private async cle(): Promise<string> {
    const cle = (await this.parametres.secret("auth.cle_signature_env")) ?? process.env.CONSOLE_JWT_SECRET;
    if (!cle || cle.length < 32) throw new UnauthorizedException("Clé de signature absente ou trop courte.");
    return cle;
  }

  private async options() {
    return {
      secret: await this.cle(),
      issuer: await this.parametres.texte("auth.jwt_emetteur", "axia-saas-console"),
      audience: await this.parametres.texte("auth.jwt_audience", "axia-saas-console"),
    };
  }

  async emettre(u: UtilisateurConsole): Promise<{ jeton: string; expireDans: number }> {
    const expireDans = await this.parametres.entier("auth.duree_jeton_acces_s", 900);
    const opts = await this.options();
    const charge: ChargeJeton = { sub: u.id, nom: u.nom, email: u.email, roles: u.roles };
    const jeton = await this.jwt.signAsync(charge, { ...opts, algorithm: "HS256", expiresIn: expireDans });
    return { jeton, expireDans };
  }

  async verifier(jeton: string): Promise<UtilisateurConsole> {
    try {
      const opts = await this.options();
      const c = await this.jwt.verifyAsync<ChargeJeton>(jeton, { ...opts, algorithms: ["HS256"] });
      return { id: c.sub, nom: c.nom, email: c.email ?? null, roles: Array.isArray(c.roles) ? c.roles : [] };
    } catch {
      throw new UnauthorizedException("Session expirée ou invalide.");
    }
  }
}
