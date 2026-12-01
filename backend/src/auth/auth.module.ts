import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../entities/user.entity';
import { MailModule } from '../mail/mail.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

// Read the signing key at module load so a missing value stops the
// application immediately. Left to @nestjs/jwt it would surface much later,
// as an obscure "secretOrPrivateKey must have a value" on the first login.
// There is deliberately no fallback value: a default secret in the source is
// a secret every reader of the repository knows.
function requireJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not set. Refusing to start without it.');
  }
  return secret;
}

@Module({
  imports: [
    // forFeature() exposes the User repository to this module only.
    // forRoot() in AppModule opens the connection; forFeature() grants access.
    TypeOrmModule.forFeature([User]),
    MailModule,
    JwtModule.register({
      secret: requireJwtSecret(),
      // Short-lived on purpose. A JWT cannot be revoked once issued, so the
      // expiry is the only thing limiting the damage of a stolen token.
      signOptions: { expiresIn: '1d' },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
  // JwtAuthGuard needs JwtService, and Nest resolves a guard inside the module
  // that declares the controller using it. Re-exporting JwtModule lets future
  // modules (claims, admin) protect their routes by importing AuthModule,
  // without each of them repeating the secret and expiry configuration.
  exports: [JwtModule],
})
export class AuthModule {}
