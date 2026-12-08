import { ApiTags } from "@nestjs/swagger";
import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { ConnexionDto, RenouvelerDto } from "./dto/connexion.dto";
import { ConsoleGuard, RequeteAuthentifiee } from "./console.guard";

@ApiTags("Authentification")
@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("connexion")
  @HttpCode(200)
  connexion(@Body() dto: ConnexionDto) {
    return this.auth.connexion(dto.identifiant, dto.motDePasse);
  }

  @Post("renouveler")
  @HttpCode(200)
  renouveler(@Body() dto: RenouvelerDto) {
    return this.auth.renouveler(dto.jetonRenouvellement);
  }

  @Post("deconnexion")
  @HttpCode(204)
  async deconnexion(@Body() dto: RenouvelerDto) {
    await this.auth.deconnexion(dto?.jetonRenouvellement);
  }

  @Get("moi")
  @UseGuards(ConsoleGuard)
  moi(@Req() req: RequeteAuthentifiee) {
    return req.utilisateur;
  }
}
