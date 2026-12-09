import { SocietesExistantesController } from "./composition/societes-existantes.controller";
import { SocietesExistantesService } from "./composition/societes-existantes.service";
import { CompositionService } from "./composition/composition.service";
import { Module } from "@nestjs/common";
import { ProvisionnementModule } from "../provisionnement/provisionnement.module";
import { DemandesController } from "./demandes.controller";
import { DemandesService } from "./demandes.service";
import { SuiviController } from "./suivi.controller";
import { SuiviService } from "./suivi.service";

/** Subscription request review and the provisioning / synchronisation tracking. */
@Module({
  imports: [ProvisionnementModule],
  controllers: [DemandesController, SuiviController, SocietesExistantesController],
  providers: [DemandesService, SuiviService, CompositionService, SocietesExistantesService],
})
export class WorkflowModule {}
