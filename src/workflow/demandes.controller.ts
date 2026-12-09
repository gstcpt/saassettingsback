import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ConsoleGuard, type RequeteAuthentifiee } from "../auth/console.guard";
import { Approbation } from "../provisionnement/provisionnement.dto";
import { ProvisionnementService } from "../provisionnement/provisionnement.service";
import { ModifierDemande, RequeteDemandes } from "./demandes.dto";
import { DemandesService } from "./demandes.service";
import { CompositionDto, CreerDemandeDto } from "./composition/composition.dto";
import { CompositionService } from "./composition/composition.service";

@ApiTags("Demandes d’abonnement")
@ApiBearerAuth()
@Controller("demandes")
@UseGuards(ConsoleGuard)
export class DemandesController {
  constructor(
    private readonly demandes: DemandesService,
    private readonly prov: ProvisionnementService,
    private readonly composition: CompositionService,
  ) {}

  @Post()
  @ApiOperation({ summary: "Créer une demande (Pending) : composition résolue et chiffrée par le serveur, snapshot figé" })
  creer(@Body() dto: CreerDemandeDto, @Req() req: RequeteAuthentifiee) {
    return this.composition.creer(dto, req.utilisateur.id);
  }

  @Get("catalogue-composition")
  @ApiOperation({ summary: "Packages actifs, modules et fonctions liées, pour composer une demande" })
  catalogueComposition() {
    return this.composition.catalogue();
  }

  @Post("previsualiser")
  @ApiOperation({ summary: "Prévisualiser : droits résolus et prix, sans rien écrire" })
  previsualiser(@Body() dto: CompositionDto) {
    return this.composition.snapshot(dto);
  }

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
  @ApiOperation({ summary: "Approuver : lance la saga de provisionnement (8 étapes) ; total requis si sur devis" })
  approuver(@Param("id", ParseIntPipe) id: number, @Body() dto: Approbation) {
    return this.prov.approuver(id, dto.prixTotal, dto.existingCompanyId, dto.echecEtapeForcee);
  }

  @Post(":id/rejeter")
  @ApiOperation({ summary: "Rejeter : Pending → Rejected" })
  rejeter(@Param("id", ParseIntPipe) id: number, @Req() req: RequeteAuthentifiee) {
    return this.demandes.decider(id, "Rejected", req.utilisateur.id);
  }
}
