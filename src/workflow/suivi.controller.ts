import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ConsoleGuard } from "../auth/console.guard";
import { RequeteSuivi } from "./suivi.dto";
import { SuiviService } from "./suivi.service";

@ApiTags("Provisionnements et synchronisations")
@ApiBearerAuth()
@Controller()
@UseGuards(ConsoleGuard)
export class SuiviController {
  constructor(private readonly suivi: SuiviService) {}

  @Get("provisionnements")
  @ApiOperation({ summary: "Provisionnements (saga d’approbation)" })
  provisionnements(@Query() r: RequeteSuivi) {
    return this.suivi.provisionnements(r);
  }

  @Get("provisionnements/:id")
  @ApiOperation({ summary: "Provisionnement avec ses étapes" })
  provisionnement(@Param("id", ParseIntPipe) id: number) {
    return this.suivi.provisionnement(id);
  }

  @Get("synchronisations")
  @ApiOperation({ summary: "Synchronisations lancées par le ROOT" })
  synchronisations(@Query() r: RequeteSuivi) {
    return this.suivi.synchronisations(r);
  }

  @Get("synchronisations/:id")
  @ApiOperation({ summary: "Synchronisation et son résultat" })
  synchronisation(@Param("id", ParseIntPipe) id: number) {
    return this.suivi.synchronisation(id);
  }
}
