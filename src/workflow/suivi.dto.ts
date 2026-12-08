import { ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, MaxLength } from "class-validator";
import { RequeteListe } from "../commun/requete-liste";

export class RequeteSuivi extends RequeteListe {
  @ApiPropertyOptional({ description: "Provisionnement : EnCours, Echec, Termine, Annule. Synchronisation : EnCours, Termine, Echec." })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  statut?: string;

  @ApiPropertyOptional({ description: "Société (Structure companies.id)." })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  companyId?: number;
}
