import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { ConsoleGuard } from "../auth/console.guard";
import { RunSynchronisation } from "./synchronisation.dto";
import { SynchronisationService } from "./synchronisation.service";

/**
 * Catalogue sync of a company, ROOT only (port of SynchronisationsController). 404 = company without subscription / unknown
 * row; 400 = refused (perimeter, dry run missing, stale or different, retired package); 409 = run already in progress.
 * A run that fails while applying is 200/201 with statut = Echec and resultat.erreur.
 */
@ApiTags("Synchronisations")
@ApiBearerAuth()
@Controller("synchronisations/:companyId")
@UseGuards(ConsoleGuard)
export class SynchronisationController {
  constructor(private readonly sync: SynchronisationService) {}

  /** Not GET synchronisations/:companyId: WorkflowModule's SuiviController already serves GET synchronisations/:id. */
  @Get("historique")
  @ApiOperation({ summary: "Historique des synchronisations de la société (50 dernières)" })
  historique(@Param("companyId", ParseIntPipe) companyId: number) {
    return this.sync.historique(companyId);
  }

  @Get("etat")
  @ApiOperation({ summary: "État actuel (lecture seule) : referentiels ou roles" })
  @ApiQuery({ name: "perimetre", enum: ["referentiels", "roles"] })
  etat(@Param("companyId", ParseIntPipe) companyId: number, @Query("perimetre") perimetre?: string) {
    return this.sync.etat(companyId, perimetre);
  }

  @Get(":id")
  @ApiOperation({ summary: "Une synchronisation avec son résultat complet" })
  detail(@Param("companyId", ParseIntPipe) companyId: number, @Param("id", ParseIntPipe) id: number) {
    return this.sync.detail(companyId, id);
  }

  @Post(["dry-run", "dry"])
  @ApiOperation({ summary: "Simulation : l’écart, écrit seulement comme sa propre ligne d’historique" })
  @ApiQuery({ name: "perimetre", required: false, enum: ["tout", "droits", "parametres", "referentiels", "roles"] })
  dryRun(@Param("companyId", ParseIntPipe) companyId: number, @Query("perimetre") perimetre?: string) {
    return this.sync.dryRun(companyId, perimetre);
  }

  @Post("run")
  @ApiOperation({ summary: "Exécution : applique l’écart du dry run s’il est inchangé" })
  run(@Param("companyId", ParseIntPipe) companyId: number, @Body() dto: RunSynchronisation) {
    return this.sync.run(companyId, dto.perimetre, dto.dryRunId);
  }
}
