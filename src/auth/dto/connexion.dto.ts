import { IsNotEmpty, IsString, MaxLength } from "class-validator";

export class ConnexionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  identifiant!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  motDePasse!: string;
}

export class RenouvelerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  jetonRenouvellement!: string;
}
