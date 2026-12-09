import { Module } from "@nestjs/common";
import { PrismaModule } from "./prisma/prisma.module";
import { RedisModule } from "./redis/redis.module";
import { ParametresModule } from "./parametres/parametres.module";
import { AuthModule } from "./auth/auth.module";
import { HealthModule } from "./health/health.module";
import { CatalogueModule } from "./catalogue/catalogue.module";
import { IntegrationModule } from "./integration/integration.module";
import { WorkflowModule } from "./workflow/workflow.module";
import { SynchronisationModule } from "./synchronisation/synchronisation.module";
import { modulesLocaux } from "./modules-locaux";

@Module({
  imports: [PrismaModule, RedisModule, ParametresModule, AuthModule, HealthModule, CatalogueModule, IntegrationModule, WorkflowModule, SynchronisationModule, ...modulesLocaux()],
})
export class AppModule {}
