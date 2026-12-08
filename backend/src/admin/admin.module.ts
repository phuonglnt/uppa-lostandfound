import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Claim } from '../entities/claim.entity';
import { UserWarning } from '../entities/user-warning.entity';
import { MailModule } from '../mail/mail.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  // AuthModule re-exports JwtModule, which JwtAuthGuard needs to verify the
  // token. RolesGuard only needs Reflector, which Nest provides everywhere.
  imports: [
    TypeOrmModule.forFeature([Claim, UserWarning]),
    AuthModule,
    MailModule,
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
