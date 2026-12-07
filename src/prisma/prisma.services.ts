import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient as SubscriptionClient } from "../generated/subscription/client";
import { PrismaClient as IdentityClient } from "../generated/identity/client";
import { PrismaClient as StructureClient } from "../generated/structure/client";

// One client per database (D-SAAS-24). Connections are lazy: a database that is down does not stop the console from starting.

@Injectable()
export class SubscriptionPrisma extends SubscriptionClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.SUBSCRIPTION_DATABASE_URL! }) });
  }
  async onModuleInit() {
    await this.$connect().catch(() => undefined);
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}

@Injectable()
export class IdentityPrisma extends IdentityClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.IDENTITY_DATABASE_URL! }) });
  }
  async onModuleInit() {
    await this.$connect().catch(() => undefined);
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}

@Injectable()
export class StructurePrisma extends StructureClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.STRUCTURE_DATABASE_URL! }) });
  }
  async onModuleInit() {
    await this.$connect().catch(() => undefined);
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
