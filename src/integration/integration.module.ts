import { Module } from "@nestjs/common";
import { IdentiteController } from "./identite.controller";
import { IdentiteService } from "./identite.service";
import { TenantsController } from "./tenants.controller";
import { TenantsService } from "./tenants.service";

/** Read bridges to the other databases (Identitydb, Structure). */
@Module({
  controllers: [IdentiteController, TenantsController],
  providers: [IdentiteService, TenantsService],
  exports: [IdentiteService, TenantsService],
})
export class IntegrationModule {}
