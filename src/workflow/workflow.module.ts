import { Module } from "@nestjs/common";
import { ProvisionnementModule } from "../provisionnement/provisionnement.module";
import { DemandesController } from "./demandes.controller";
import { DemandesService } from "./demandes.service";
import { SuiviController } from "./suivi.controller";
import { SuiviService } from "./suivi.service";

/** Subscription request review and the provisioning / synchronisation tracking. */
@Module({
  imports: [ProvisionnementModule],
  controllers: [DemandesController, SuiviController],
  providers: [DemandesService, SuiviService],
})
export class WorkflowModule {}
