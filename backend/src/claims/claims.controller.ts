import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClaimsService } from './claims.service';
import { CreateClaimDto } from './dto/create-claim.dto';

// Every route here needs a signed-in student, so the guard goes on the class
// instead of being repeated on each method. Forgetting it on one method is
// exactly how a route ends up unprotected without any compiler complaint.
@Controller('claims')
@UseGuards(JwtAuthGuard)
export class ClaimsController {
  constructor(private readonly claimsService: ClaimsService) {}

  // POST /api/claims
  // The claimant is read from the token, never from the body: @CurrentUser
  // returns the payload JwtAuthGuard attached after checking the signature.
  @Post()
  create(
    @Body() dto: CreateClaimDto,
    @CurrentUser('sub') claimantId: number,
  ) {
    return this.claimsService.create(dto, claimantId);
  }
}
