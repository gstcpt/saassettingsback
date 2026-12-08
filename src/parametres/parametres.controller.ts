import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Body, Controller, Get, Param, Patch, Req, UseGuards } from "@nestjs/common";
import { ConsoleGuard, RequeteAuthentifiee } from "../auth/console.guard";
import { lireSecret } from "../config/env";
import { ModifierParametreDto } from "./dto/modifier-parametre.dto";
import { Parametre, ParametresService } from "./parametres.service";

const MASQUE = "••••••••";

/** Secret rows never leave the server in clear; 'env' rows say whether the named variable is set in the container. */
function exposer(p: Parametre) {
  return {
    ...p,
    valeur: p.estSecret ? MASQUE : p.valeur,
    valeurDefaut: p.estSecret ? MASQUE : p.valeurDefaut,
    variablePresente: p.typeValeur === "env" ? lireSecret(p.valeur) !== undefined : null,
  };
}

@ApiTags("Paramètres")
@ApiBearerAuth()
@Controller("parametres")
@UseGuards(ConsoleGuard)
export class ParametresController {
  constructor(private readonly parametres: ParametresService) {}

  @Get()
  async lister() {
    const groupes = new Map<string, ReturnType<typeof exposer>[]>();
    for (const p of await this.parametres.tous()) {
      const liste = groupes.get(p.groupe) ?? [];
      liste.push(exposer(p));
      groupes.set(p.groupe, liste);
    }
    return [...groupes.entries()].map(([groupe, parametres]) => ({ groupe, parametres }));
  }

  @Patch(":cle")
  async modifier(@Param("cle") cle: string, @Body() dto: ModifierParametreDto, @Req() req: RequeteAuthentifiee) {
    const p = await this.parametres.modifier(cle, dto.valeur, dto.motif, req.utilisateur.nom);
    return exposer(p);
  }

  @Get(":cle/historique")
  async historique(@Param("cle") cle: string) {
    const p = (await this.parametres.tous()).find((x) => x.cle === cle);
    const lignes = await this.parametres.historique(cle);
    if (!p?.estSecret) return lignes;
    return lignes.map((h) => ({ ...h, ancienneValeur: MASQUE, nouvelleValeur: MASQUE }));
  }
}
