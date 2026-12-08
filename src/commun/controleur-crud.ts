import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query, Req, Type, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { ConsoleGuard, type RequeteAuthentifiee } from "../auth/console.guard";
import { Crud } from "./crud";
import { definis } from "./erreurs";
import { extraireFiltres, requeteFiltree, valider } from "./filtres";
import { RequeteListe } from "./requete-liste";

export interface DefinitionCrud {
  chemin: string;
  tag: string;
  libelle: string;
  creer: Type<object>;
  modifier: Type<object>;
  /** Integer fields usable as `?champ=valeur` list filters. */
  filtres?: string[];
}

/** Service contract a CRUD controller relies on. */
export interface FournisseurCrud {
  readonly crud: Crud;
}

/**
 * Builds a ROOT-only controller with list / read / create / update / delete / restore.
 * Usage: `export class ModulesController extends ControleurCrud(def) { constructor(s: ModulesService) { super(s); } }`
 */
export function ControleurCrud(def: DefinitionCrud) {
  const filtres = def.filtres ?? [];
  const Requete = requeteFiltree(filtres);

  @ApiTags(def.tag)
  @ApiBearerAuth()
  @Controller(def.chemin)
  @UseGuards(ConsoleGuard)
  class Base {
    constructor(readonly service: FournisseurCrud) {}

    @Get()
    @ApiOperation({ summary: `Lister : ${def.libelle}` })
    @ApiQuery({ type: Requete })
    lister(@Query(valider(Requete)) r: object) {
      return this.service.crud.lister(r as RequeteListe, extraireFiltres(r, filtres));
    }

    @Get(":id")
    @ApiOperation({ summary: `Lire : ${def.libelle}` })
    lire(@Param("id", ParseIntPipe) id: number) {
      return this.service.crud.lire(id);
    }

    @Post()
    @ApiBody({ type: def.creer })
    @ApiOperation({ summary: `Créer : ${def.libelle}` })
    creer(@Body(valider(def.creer)) dto: object, @Req() req: RequeteAuthentifiee) {
      return this.service.crud.creer(definis(dto) as Record<string, unknown>, req.utilisateur.id);
    }

    @Patch(":id")
    @ApiBody({ type: def.modifier })
    @ApiOperation({ summary: `Modifier : ${def.libelle}` })
    modifier(@Param("id", ParseIntPipe) id: number, @Body(valider(def.modifier)) dto: object, @Req() req: RequeteAuthentifiee) {
      return this.service.crud.modifier(id, definis(dto) as Record<string, unknown>, req.utilisateur.id);
    }

    @Delete(":id")
    @HttpCode(204)
    @ApiOperation({ summary: `Supprimer : ${def.libelle}` })
    supprimer(@Param("id", ParseIntPipe) id: number, @Req() req: RequeteAuthentifiee) {
      return this.service.crud.supprimer(id, req.utilisateur.id);
    }

    @Post(":id/restaurer")
    @ApiOperation({ summary: `Restaurer : ${def.libelle}` })
    restaurer(@Param("id", ParseIntPipe) id: number, @Req() req: RequeteAuthentifiee) {
      return this.service.crud.restaurer(id, req.utilisateur.id);
    }
  }
  return Base;
}
