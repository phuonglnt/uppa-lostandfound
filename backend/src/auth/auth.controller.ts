import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import type { JwtPayload } from './jwt-payload';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyDto } from './dto/verify.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // POST /api/auth/register
  // Validation is handled by RegisterDto + the global ValidationPipe,
  // so by the time we get here the payload is already clean.
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  // POST /api/auth/verify
  // Nest answers 201 to every POST by default, which would be wrong here:
  // this route updates an existing account rather than creating a resource.
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  verify(@Body() dto: VerifyDto) {
    return this.authService.verify(dto);
  }

  // POST /api/auth/login
  // A POST although nothing is created, because the password must travel in
  // the body: a GET would put it in the URL, where it ends up in browser
  // history, proxy logs and the Referer header.
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  // GET /api/auth/me
  // Answers "who am I?" straight from the token, with no database round trip.
  // The frontend calls it after a page reload to restore the session from the
  // token it kept, and it doubles as the simplest proof that the guard works.
  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: JwtPayload) {
    return { id: user.sub, email: user.email, role: user.role };
  }
}
