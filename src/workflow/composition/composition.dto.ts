import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from "class-validator";
import { DUREES } from "./tarif";

export class ModuleChoisiDto {
  @ApiProperty() @IsInt() moduleId!: number;
  @ApiPropertyOptional({ type: [Number], description: "Vide = toutes les fonctions du module." })
  @IsOptional() @IsArray() @ArrayMaxSize(2000) @IsInt({ each: true }) functions?: number[];
}

/** Composition of a request: a package (minus excluded modules) or a selection of modules / functions. */
export class CompositionDto {
  @ApiProperty({ enum: ["package", "selection"] }) @IsIn(["package", "selection"]) forme!: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() packageId?: number;
  @ApiPropertyOptional({ type: [Number] }) @IsOptional() @IsArray() @IsInt({ each: true }) modulesExclus?: number[];
  @ApiPropertyOptional({ type: [ModuleChoisiDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ModuleChoisiDto)
  modules?: ModuleChoisiDto[];
  @ApiPropertyOptional({ enum: DUREES }) @IsOptional() @IsIn(DUREES) duree?: string;
  @ApiPropertyOptional({ description: "Clé de paramétrage → valeur choisie." }) @IsOptional() @IsObject() settings?: Record<string, number>;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) buyerCompanyTitle?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) buyerEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(50) buyerPhone?: string;
}

/** Creation: same composition, buyer required. */
export class CreerDemandeDto extends CompositionDto {
  @ApiProperty() @IsString() @MaxLength(255) declare buyerCompanyTitle: string;
  @ApiProperty() @IsEmail() @MaxLength(255) declare buyerEmail: string;
  @ApiProperty() @IsString() @MaxLength(50) declare buyerPhone: string;
}
