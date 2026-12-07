import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import { JetonService, UtilisateurConsole } from "./jeton.service";
import { estRoleConsole } from "./roles";

export interface RequeteAuthentifiee extends Request {
  utilisateur: UtilisateurConsole;
}

/** Requires a valid console token carrying the ROOT (or superadmin) role. */
@Injectable()
export class ConsoleGuard implements CanActivate {
  constructor(private readonly jetons: JetonService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequeteAuthentifiee>();
    const entete = req.headers.authorization ?? "";
    const [schema, jeton] = entete.split(" ");
    if (schema?.toLowerCase() !== "bearer" || !jeton) throw new UnauthorizedException("Authentification requise.");
    const u = await this.jetons.verifier(jeton);
    if (!u.roles.some(estRoleConsole)) throw new ForbiddenException("Accès réservé au ROOT.");
    req.utilisateur = u;
    return true;
  }
}
