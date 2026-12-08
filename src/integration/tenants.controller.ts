import { Body, Controller, Get, Param, ParseIntPipe, Patch, Query, Req, UseGuards } from "@nestjs/common";
import { IsIn } from "class-validator";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ConsoleGuard, type RequeteAuthentifiee } from "../auth/console.guard";
import { RequeteListe } from "../commun/requete-liste";
import { TenantsService } from "./tenants.service";

class ChangementStatut {
  @IsIn(["Active", "Inactive", "Blocked"])
  statut!: string;
}

@ApiTags("Intégration — Tenants (Structure)")
@ApiBearerAuth()
@Controller("tenants")
@UseGuards(ConsoleGuard)
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  @ApiOperation({ summary: "Sociétés (Structure) avec abonnement actif et nombre d'utilisateurs" })
  lister(@Query() r: RequeteListe) {
    return this.tenants.lister(r);
  }

  @Get(":id")
  @ApiOperation({ summary: "Fiche tenant : société, filiales, abonnements, provisionnements, synchronisations" })
  lire(@Param("id", ParseIntPipe) id: number) {
    return this.tenants.lire(id);
  }

  @Patch(":id/statut")
  @ApiOperation({ summary: "Activer / désactiver une société (companies.statue)" })
  changerStatut(@Param("id", ParseIntPipe) id: number, @Body() dto: ChangementStatut, @Req() req: RequeteAuthentifiee) {
    return this.tenants.changerStatut(id, dto.statut, req.utilisateur.id);
  }
}
