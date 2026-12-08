import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ConsoleGuard, type RequeteAuthentifiee } from "../auth/console.guard";
import { Relance } from "./provisionnement.dto";
import { ProvisionnementService } from "./provisionnement.service";

@ApiTags("Provisionnement")
@ApiBearerAuth()
@Controller("demandes/:id/provisionnement")
@UseGuards(ConsoleGuard)
export class ProvisionnementController {
  constructor(private readonly prov: ProvisionnementService) {}

  @Get()
  @ApiOperation({ summary: "Dernière course de provisionnement de la demande (étapes), ou null" })
  lire(@Param("id", ParseIntPipe) id: number) {
    return this.prov.lire(id);
  }

  @Post("relancer")
  @ApiOperation({ summary: "Relancer une course en échec (ou interrompue) depuis l’étape en échec" })
  relancer(@Param("id", ParseIntPipe) id: number, @Body() dto: Relance) {
    return this.prov.relancer(id, dto.echecEtapeForcee);
  }

  @Post("mot-de-passe")
  @ApiOperation({ summary: "Régénérer le mot de passe du super administrateur créé par la course (affiché une fois)" })
  regenerer(@Param("id", ParseIntPipe) id: number, @Req() req: RequeteAuthentifiee) {
    return this.prov.regenererMotDePasse(id, req.utilisateur.id);
  }
}
