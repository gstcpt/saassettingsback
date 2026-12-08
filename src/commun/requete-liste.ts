import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import { IsBoolean, IsInt, IsOptional, IsString, Max, Min } from "class-validator";

/** Common list query: page, size, free-text search, include soft-deleted rows. */
export class RequeteListe {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  taille?: number = 50;

  @ApiPropertyOptional({ description: "Recherche libre sur les colonnes texte de l'entité." })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ default: false, description: "Inclure les lignes supprimées (is_deleted)." })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true" || value === "1")
  @IsBoolean()
  supprimes?: boolean = false;
}

export interface Page<T> {
  elements: T[];
  total: number;
  page: number;
  taille: number;
}
