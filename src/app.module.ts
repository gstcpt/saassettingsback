import { Module } from "@nestjs/common";
import { PrismaModule } from "./prisma/prisma.module";
import { RedisModule } from "./redis/redis.module";
import { ParametresModule } from "./parametres/parametres.module";
import { AuthModule } from "./auth/auth.module";
import { HealthModule } from "./health/health.module";

@Module({
  imports: [PrismaModule, RedisModule, ParametresModule, AuthModule, HealthModule],
})
export class AppModule {}
