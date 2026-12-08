import { ApiTags } from "@nestjs/swagger";
import { Controller, Get, Inject } from "@nestjs/common";
import Redis from "ioredis";
import { REDIS } from "../redis/redis.module";
import { IdentityPrisma, StructurePrisma, SubscriptionPrisma } from "../prisma/prisma.services";

type Etat = "ok" | "ko";

/** Liveness and dependency probe. Reports state only, never connection details. */
@ApiTags("Santé")
@Controller("health")
export class HealthController {
  constructor(
    private readonly subscription: SubscriptionPrisma,
    private readonly identity: IdentityPrisma,
    private readonly structure: StructurePrisma,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get()
  async etat() {
    const sonde = async (f: () => Promise<unknown>): Promise<Etat> => {
      try {
        await f();
        return "ok";
      } catch {
        return "ko";
      }
    };
    const [subscription, identity, structure, redis] = await Promise.all([
      sonde(() => this.subscription.$queryRaw`SELECT 1`),
      sonde(() => this.identity.$queryRaw`SELECT 1`),
      sonde(() => this.structure.$queryRaw`SELECT 1`),
      sonde(() => this.redis.ping()),
    ]);
    const dependances = { subscription, identity, structure, redis };
    const statut = Object.values(dependances).every((e) => e === "ok") ? "ok" : "degrade";
    return { statut, dependances };
  }
}
