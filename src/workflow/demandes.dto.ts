import { ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, MaxLength } from "class-validator";
import { RequeteListe } from "../commun/requete-liste";

export const STATUTS = ["Pending", "Approved", "Rejected", "Provisioning", "ProvisioningFailed", "Active", "Draft", "Submitted", "UnderReview", "Cancelled", "Expired"] as const;
export type Statut = (typeof STATUTS)[number];

export class RequeteDemandes extends RequeteListe {
  @ApiPropertyOptional({ enum: STATUTS })
  @IsOptional()
  @IsIn(STATUTS)
  statut?: Statut;

  @ApiPropertyOptional({ description: "Several statuses, comma separated (Pending,Submitted)." })
  @IsOptional()
  @Matches(new RegExp(`^(${STATUTS.join("|")})(,(${STATUTS.join("|")}))*$`), { message: "statuts : liste de statuts séparés par des virgules." })
  statuts?: string;
}

/** Only a Pending request can be edited. */
export class ModifierDemande {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) buyerCompanyTitle?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(255) buyerEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(50) buyerPhone?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() packId?: number;
  @ApiPropertyOptional({ enum: ["3m", "6m", "1a", "2a", "3a", "vie"] }) @IsOptional() @IsIn(["3m", "6m", "1a", "2a", "3a", "vie"]) duree?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() prixTotal?: number;
}
