import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ConsoleGuard } from "../auth/console.guard";
import { RequeteListe } from "../commun/requete-liste";
import { TenantsService } from "./tenants.service";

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
}
