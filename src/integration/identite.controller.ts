import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional } from "class-validator";
import { ConsoleGuard } from "../auth/console.guard";
import { RequeteListe } from "../commun/requete-liste";
import { IdentiteService } from "./identite.service";

export class RequeteUtilisateurs extends RequeteListe {
  @ApiPropertyOptional({ description: "Filtrer sur la société (IdSociete)." })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  societeId?: number;
}

@ApiTags("Intégration — Identité (lecture)")
@ApiBearerAuth()
@Controller("identite")
@UseGuards(ConsoleGuard)
export class IdentiteController {
  constructor(private readonly identite: IdentiteService) {}

  @Get("utilisateurs")
  @ApiOperation({ summary: "Utilisateurs ERP (Identitydb), sans données sensibles" })
  utilisateurs(@Query() r: RequeteUtilisateurs) {
    return this.identite.utilisateurs(r, r.societeId);
  }

  @Get("roles")
  @ApiOperation({ summary: "Rôles ERP (Identitydb) avec nombre d'utilisateurs" })
  roles() {
    return this.identite.roles();
  }
}
