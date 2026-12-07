import "reflect-metadata";
import { Logger, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { readBootstrapEnv } from "./config/env";
import { ParametresService } from "./parametres/parametres.service";

async function demarrer() {
  const env = readBootstrapEnv();
  const app = await NestFactory.create(AppModule);
  app.use(helmet());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  const origines = await app
    .get(ParametresService)
    .liste("console.origines_cors")
    .catch(() => [] as string[]);
  app.enableCors({ origin: origines.length > 0 ? origines : false, credentials: false });

  app.enableShutdownHooks();
  await app.listen(env.port, "0.0.0.0");
  new Logger("Console").log(`API console SaaS à l'écoute sur le port ${env.port}`);
}

void demarrer();
