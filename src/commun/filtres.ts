import { Type as TypeNest, ValidationPipe } from "@nestjs/common";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional } from "class-validator";
import { RequeteListe } from "./requete-liste";

/** Validation bound to a concrete DTO class (decorator metadata is lost inside a mixin). */
export const valider = (type: TypeNest<unknown>) =>
  new ValidationPipe({ expectedType: type, whitelist: true, forbidNonWhitelisted: true, transform: true });

/** List query = RequeteListe + optional integer equality filters (e.g. moduleId). */
export function requeteFiltree(filtres: string[]): TypeNest<RequeteListe> {
  class RequeteFiltree extends RequeteListe {}
  for (const f of filtres) {
    const p = RequeteFiltree.prototype;
    ApiPropertyOptional({ type: Number, description: `Filtre d'égalité sur ${f}.` })(p, f);
    IsOptional()(p, f);
    Type(() => Number)(p, f);
    IsInt()(p, f);
  }
  return RequeteFiltree;
}

/** Picks the defined filter values out of a validated query. */
export function extraireFiltres(r: object, filtres: string[]): Record<string, number> {
  const o = r as Record<string, unknown>;
  return Object.fromEntries(filtres.filter((f) => typeof o[f] === "number").map((f) => [f, o[f] as number]));
}
