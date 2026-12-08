import { Module } from "@nestjs/common";
import { DemandesController } from "./demandes.controller";
import { DemandesService } from "./demandes.service";
import { SuiviController } from "./suivi.controller";
import { SuiviService } from "./suivi.service";

/** Subscription request review and the provisioning / synchronisation tracking. */
@Module({
  controllers: [DemandesController, SuiviController],
  providers: [DemandesService, SuiviService],
})
export class WorkflowModule {}
