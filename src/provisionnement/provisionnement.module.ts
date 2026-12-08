import { Module } from "@nestjs/common";
import { Courses } from "./courses";
import { ProvisionnementController } from "./provisionnement.controller";
import { ProvisionnementService } from "./provisionnement.service";

/** The 8-step provisioning saga (Structure, Subscription, Identity), port of the .NET Phase D saga. */
@Module({
  controllers: [ProvisionnementController],
  providers: [Courses, ProvisionnementService],
  exports: [ProvisionnementService],
})
export class ProvisionnementModule {}
