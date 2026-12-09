import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";

/** Body of run: the perimeter and the dry run whose diff is applied. */
export class RunSynchronisation {
  @ApiPropertyOptional({ description: "tout (défaut), droits, parametres, referentiels, roles" })
  @IsOptional() @IsString() @MaxLength(20)
  perimetre?: string;

  @ApiProperty({ description: "Id du dry run (même société, même périmètre, moins de 30 min)" })
  @IsInt() @Min(1)
  dryRunId!: number;
}
