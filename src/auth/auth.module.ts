import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JetonService } from "./jeton.service";
import { ConsoleGuard } from "./console.guard";

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, JetonService, ConsoleGuard],
  exports: [JetonService, ConsoleGuard],
})
export class AuthModule {}
