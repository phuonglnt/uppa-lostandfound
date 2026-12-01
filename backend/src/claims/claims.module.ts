import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Claim } from '../entities/claim.entity';
import { ClaimsController } from './claims.controller';
import { ClaimsService } from './claims.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Claim]),
    // JwtAuthGuard is resolved inside this module, so JwtService has to be
    // reachable from here. AuthModule re-exports JwtModule precisely for this,
    // which keeps the secret and expiry configured in one place.
    AuthModule,
  ],
  controllers: [ClaimsController],
  providers: [ClaimsService],
})
export class ClaimsModule {}
