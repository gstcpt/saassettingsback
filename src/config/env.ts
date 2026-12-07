// Bootstrap environment: the only settings read from the container. Everything else lives in console_parametres.
const REQUIRED = [
  "SUBSCRIPTION_DATABASE_URL",
  "IDENTITY_DATABASE_URL",
  "STRUCTURE_DATABASE_URL",
  "CONSOLE_JWT_SECRET",
  "REDIS_URL",
] as const;

export interface BootstrapEnv {
  subscriptionUrl: string;
  identityUrl: string;
  structureUrl: string;
  redisUrl: string;
  port: number;
}

export function readBootstrapEnv(): BootstrapEnv {
  const missing = REQUIRED.filter((k) => !process.env[k] || process.env[k]!.trim() === "");
  if (missing.length > 0) {
    throw new Error(`Variables d'environnement manquantes : ${missing.join(", ")}`);
  }
  if ((process.env.CONSOLE_JWT_SECRET ?? "").length < 32) {
    throw new Error("CONSOLE_JWT_SECRET doit contenir au moins 32 caractères.");
  }
  return {
    subscriptionUrl: process.env.SUBSCRIPTION_DATABASE_URL!,
    identityUrl: process.env.IDENTITY_DATABASE_URL!,
    structureUrl: process.env.STRUCTURE_DATABASE_URL!,
    redisUrl: process.env.REDIS_URL!,
    port: Number(process.env.PORT ?? 9020),
  };
}

/** Reads a secret from the environment variable named by a console_parametres key of type 'env'. */
export function lireSecret(nomVariable: string): string | undefined {
  const v = process.env[nomVariable];
  return v && v.length > 0 ? v : undefined;
}
