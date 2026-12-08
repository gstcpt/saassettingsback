import "reflect-metadata";
import { Logger, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";
import { readBootstrapEnv } from "./config/env";
import { PARAMETRES_DEFAUT } from "./parametres/parametres.defauts";
import { ParametresService } from "./parametres/parametres.service";

async function demarrer() {
  const env = readBootstrapEnv();
  const app = await NestFactory.create(AppModule);
  app.use((req: { path: string }, res: unknown, next: () => void) =>
    req.path.startsWith("/docs") ? helmet({ contentSecurityPolicy: false })(req as never, res as never, next) : helmet()(req as never, res as never, next),
  );
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  // Origins read per preflight (Redis-cached settings), so a database down at boot does not disable CORS until restart.
  const parametres = app.get(ParametresService);
  const defaut = (PARAMETRES_DEFAUT.find((p) => p.cle === "console.origines_cors")?.valeurDefaut ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean);
  app.enableCors({
    credentials: false,
    origin: (origine: string | undefined, rappel: (e: Error | null, ok?: boolean) => void) => {
      if (!origine) return rappel(null, false);
      parametres.liste("console.origines_cors")
        .then((l) => (l.length ? l : defaut), () => defaut)
        .then((l) => rappel(null, l.includes(origine)), () => rappel(null, false));
    },
  });

  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle("API console SaaS")
      .setDescription("Console ROOT : catalogue, rôles, réglages, packs, demandes, abonnements, tenants, synchronisations.")
      .setVersion("1.0")
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup("docs", app, doc, { swaggerOptions: { persistAuthorization: true } });
  app.enableShutdownHooks();
  await app.listen(env.port, "0.0.0.0");
  new Logger("Console").log(`API console SaaS à l'écoute sur le port ${env.port}`);
}

void demarrer();
