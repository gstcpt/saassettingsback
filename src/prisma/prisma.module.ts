import { Global, Module } from "@nestjs/common";
import { IdentityPrisma, StructurePrisma, SubscriptionPrisma } from "./prisma.services";

@Global()
@Module({
  providers: [SubscriptionPrisma, IdentityPrisma, StructurePrisma],
  exports: [SubscriptionPrisma, IdentityPrisma, StructurePrisma],
})
export class PrismaModule {}
