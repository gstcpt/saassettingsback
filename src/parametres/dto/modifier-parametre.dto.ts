import { IsOptional, IsString, MaxLength } from "class-validator";

export class ModifierParametreDto {
  @IsString()
  @MaxLength(4000)
  valeur!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  motif?: string;
}
