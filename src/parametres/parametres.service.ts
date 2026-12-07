import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import Redis from "ioredis";
import { REDIS } from "../redis/redis.module";
import { SubscriptionPrisma } from "../prisma/prisma.services";
import { lireSecret } from "../config/env";
import { PARAMETRES_DEFAUT, ParametreDefaut, TypeValeur } from "./parametres.defauts";

const CLE_CACHE = "console:parametres";

export interface Parametre extends ParametreDefaut {
  dateModification: string | null;
  modifiePar: string | null;
}

/** Console settings (console_parametres). Read through a short Redis cache; built-in defaults while SQL 39 has not run. */
@Injectable()
export class ParametresService {
  private readonly log = new Logger(ParametresService.name);
  private tableAbsenteSignalee = false;

  constructor(
    private readonly db: SubscriptionPrisma,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async tous(): Promise<Parametre[]> {
    const enCache = await this.redis.get(CLE_CACHE).catch(() => null);
    if (enCache) return JSON.parse(enCache) as Parametre[];

    const liste = await this.lireBase();
    const ttl = this.entierDans(liste, "cache.duree_parametres_s", 60);
    if (ttl > 0) await this.redis.set(CLE_CACHE, JSON.stringify(liste), "EX", ttl).catch(() => undefined);
    return liste;
  }

  private async lireBase(): Promise<Parametre[]> {
    try {
      const lignes = await this.db.consoleParametre.findMany({ orderBy: [{ groupe: "asc" }, { ordre: "asc" }] });
      return lignes.map((l) => ({
        cle: l.cle,
        groupe: l.groupe,
        libelle: l.libelle,
        description: l.description,
        typeValeur: l.typeValeur as TypeValeur,
        valeur: l.valeur ?? "",
        valeurDefaut: l.valeurDefaut ?? "",
        estSecret: l.estSecret,
        modifiable: l.modifiable,
        redemarrageRequis: l.redemarrageRequis,
        ordre: l.ordre,
        dateModification: l.dateModification?.toISOString() ?? null,
        modifiePar: l.modifiePar,
      }));
    } catch (e) {
      if (estTableAbsente(e)) {
        if (!this.tableAbsenteSignalee) {
          this.log.warn("Table console_parametres absente (script SQL 39 non exécuté) : valeurs par défaut utilisées.");
          this.tableAbsenteSignalee = true;
        }
        return PARAMETRES_DEFAUT.map((p) => ({ ...p, dateModification: null, modifiePar: null }));
      }
      throw e;
    }
  }

  async valeur(cle: string): Promise<string> {
    const p = (await this.tous()).find((x) => x.cle === cle);
    if (p) return p.valeur;
    const d = PARAMETRES_DEFAUT.find((x) => x.cle === cle);
    return d?.valeur ?? "";
  }

  async texte(cle: string, defaut = ""): Promise<string> {
    const v = await this.valeur(cle);
    return v === "" ? defaut : v;
  }

  async entier(cle: string, defaut: number): Promise<number> {
    const n = Number.parseInt(await this.valeur(cle), 10);
    return Number.isFinite(n) ? n : defaut;
  }

  async booleen(cle: string, defaut: boolean): Promise<boolean> {
    const v = (await this.valeur(cle)).trim().toLowerCase();
    if (v === "true") return true;
    if (v === "false") return false;
    return defaut;
  }

  async liste(cle: string): Promise<string[]> {
    return (await this.valeur(cle))
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }

  /** Value of a secret whose environment variable name is stored under the key (type 'env'). */
  async secret(cle: string): Promise<string | undefined> {
    const nom = await this.valeur(cle);
    return nom ? lireSecret(nom) : undefined;
  }

  private entierDans(liste: Parametre[], cle: string, defaut: number): number {
    const n = Number.parseInt(liste.find((p) => p.cle === cle)?.valeur ?? "", 10);
    return Number.isFinite(n) ? n : defaut;
  }

  async modifier(cle: string, valeur: string, motif: string | undefined, auteur: string): Promise<Parametre> {
    const actuel = (await this.lireBase()).find((p) => p.cle === cle);
    if (!actuel) throw new NotFoundException("Paramètre inconnu.");
    if (!actuel.modifiable) throw new ForbiddenException("Ce paramètre n'est pas modifiable depuis la console.");
    const propre = valider(actuel.typeValeur, valeur);

    try {
      await this.db.$transaction([
        this.db.consoleParametre.update({
          where: { cle },
          data: { valeur: propre, dateModification: new Date(), modifiePar: auteur },
        }),
        this.db.consoleParametreHistorique.create({
          data: { cle, ancienneValeur: actuel.valeur, nouvelleValeur: propre, modifiePar: auteur, motif: motif?.trim() || null },
        }),
      ]);
    } catch (e) {
      if (estTableAbsente(e)) {
        throw new ServiceUnavailableException("La table console_parametres n'existe pas encore : exécutez le script SQL 39.");
      }
      throw e;
    }
    await this.redis.del(CLE_CACHE).catch(() => undefined);
    const apres = (await this.lireBase()).find((p) => p.cle === cle);
    return apres!;
  }

  async historique(cle: string) {
    try {
      const lignes = await this.db.consoleParametreHistorique.findMany({
        where: { cle },
        orderBy: { dateModification: "desc" },
        take: 100,
      });
      return lignes.map((h) => ({
        id: h.id.toString(),
        cle: h.cle,
        ancienneValeur: h.ancienneValeur,
        nouvelleValeur: h.nouvelleValeur,
        modifiePar: h.modifiePar,
        dateModification: h.dateModification.toISOString(),
        motif: h.motif,
      }));
    } catch (e) {
      if (estTableAbsente(e)) return [];
      throw e;
    }
  }
}

function estTableAbsente(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === "P2021" || code === "42P01";
}

/** Checks a value against its declared type and returns it normalised. */
export function valider(type: TypeValeur, brute: string): string {
  const v = (brute ?? "").trim();
  const refus = (m: string) => {
    throw new BadRequestException(m);
  };
  switch (type) {
    case "entier":
    case "duree_s":
      if (!/^-?\d+$/.test(v)) refus("Un nombre entier est attendu.");
      if (type === "duree_s" && Number(v) < 0) refus("Une durée ne peut pas être négative.");
      return String(Number(v));
    case "booleen":
      if (v !== "true" && v !== "false") refus("Valeur attendue : true ou false.");
      return v;
    case "url":
      if (v === "") return v;
      try {
        const u = new URL(v);
        if (u.protocol !== "http:" && u.protocol !== "https:") refus("L'adresse doit commencer par http:// ou https://.");
      } catch {
        refus("Adresse invalide.");
      }
      return v.replace(/\/+$/, "");
    case "email":
      if (v !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) refus("Adresse e-mail invalide.");
      return v;
    case "liste":
      return v
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
        .join(",");
    case "json":
      try {
        JSON.parse(v);
      } catch {
        refus("JSON invalide.");
      }
      return v;
    case "env":
      if (!/^[A-Z_][A-Z0-9_]*$/.test(v)) refus("Nom de variable d'environnement invalide.");
      return v;
    default:
      return v;
  }
}
