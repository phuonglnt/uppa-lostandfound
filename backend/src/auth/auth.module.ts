import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../entities/user.entity';
import { MailModule } from '../mail/mail.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [
    // forFeature() exposes the User repository to this module only.
    // forRoot() in AppModule opens the connection; forFeature() grants access.
    TypeOrmModule.forFeature([User]),
    MailModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        // Short-lived on purpose. A JWT cannot be revoked once issued, so the
        // expiry is the only thing limiting the damage of a stolen token.
        signOptions: { expiresIn: '1d' },
      }),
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
