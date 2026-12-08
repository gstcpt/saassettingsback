import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ConsoleGuard, type RequeteAuthentifiee } from "../auth/console.guard";
import { ModifierDemande, RequeteDemandes } from "./demandes.dto";
import { DemandesService } from "./demandes.service";

@ApiTags("Demandes d’abonnement")
@ApiBearerAuth()
@Controller("demandes")
@UseGuards(ConsoleGuard)
export class DemandesController {
  constructor(private readonly demandes: DemandesService) {}

  @Get()
  @ApiOperation({ summary: "Lister les demandes (filtre par statut, recherche société / e-mail)" })
  lister(@Query() r: RequeteDemandes) {
    return this.demandes.lister(r);
  }

  @Get("statistiques")
  @ApiOperation({ summary: "Nombre de demandes par statut" })
  statistiques() {
    return this.demandes.statistiques();
  }

  @Get(":id")
  @ApiOperation({ summary: "Demande, pack, abonnements créés et provisionnements (avec étapes)" })
  lire(@Param("id", ParseIntPipe) id: number) {
    return this.demandes.lire(id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Modifier une demande en attente (Pending)" })
  modifier(@Param("id", ParseIntPipe) id: number, @Body() dto: ModifierDemande, @Req() req: RequeteAuthentifiee) {
    return this.demandes.modifier(id, dto, req.utilisateur.id);
  }

  @Post(":id/approuver")
  @ApiOperation({ summary: "Approuver : Pending → Approved" })
  approuver(@Param("id", ParseIntPipe) id: number, @Req() req: RequeteAuthentifiee) {
    return this.demandes.decider(id, "Approved", req.utilisateur.id);
  }

  @Post(":id/rejeter")
  @ApiOperation({ summary: "Rejeter : Pending → Rejected" })
  rejeter(@Param("id", ParseIntPipe) id: number, @Req() req: RequeteAuthentifiee) {
    return this.demandes.decider(id, "Rejected", req.utilisateur.id);
  }
}
