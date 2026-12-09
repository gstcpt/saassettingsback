import { Module } from "@nestjs/common";
import { SynchronisationController } from "./synchronisation.controller";
import { SynchronisationService } from "./synchronisation.service";

/** ROOT-launched catalogue sync of a company (droits, parametres, referentiels, roles): dry run, then run. */
@Module({
  controllers: [SynchronisationController],
  providers: [SynchronisationService],
  exports: [SynchronisationService],
})
export class SynchronisationModule {}
