import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsIn, IsInt, IsOptional, ValidateNested } from "class-validator";
import { ConsoleGuard, type RequeteAuthentifiee } from "../../auth/console.guard";
import { SocietesExistantesService } from "./societes-existantes.service";
import { DUREES } from "./tarif";

class SocieteAAbonner {
  @ApiProperty() @IsInt() companyId!: number;
  @ApiPropertyOptional() @IsOptional() @IsEmail() adminEmail?: string;
}

class AbonnerSocietes {
  @ApiProperty({ type: [SocieteAAbonner] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => SocieteAAbonner)
  societes!: SocieteAAbonner[];
  @ApiPropertyOptional({ description: "Absent = Gold sans le module Abonnement." }) @IsOptional() @IsInt() packageId?: number;
  @ApiPropertyOptional({ type: [Number] }) @IsOptional() @IsArray() @IsInt({ each: true }) modulesExclus?: number[];
  @ApiPropertyOptional({ enum: DUREES }) @IsOptional() @IsIn(DUREES) duree?: string;
}

@ApiTags("Sociétés existantes")
@ApiBearerAuth()
@Controller("societes-existantes")
@UseGuards(ConsoleGuard)
export class SocietesExistantesController {
  constructor(private readonly service: SocietesExistantesService) {}

  @Get()
  @ApiOperation({ summary: "Sociétés de Structure sans abonnement (utilisateurs, super-admin, e-mail proposé)" })
  lister() {
    return this.service.lister();
  }

  @Post("abonner")
  @ApiOperation({ summary: "Abonner des sociétés existantes : une demande + approbation (saga) par société ; mots de passe rendus une seule fois" })
  abonner(@Body() b: AbonnerSocietes, @Req() req: RequeteAuthentifiee) {
    return this.service.abonner(b.societes, b.packageId, b.modulesExclus, b.duree, req.utilisateur.id);
  }
}
