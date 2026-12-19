import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClaimsService } from './claims.service';
import { CreateClaimDto } from './dto/create-claim.dto';
import { HandoffOutcomeDto } from './dto/handoff-outcome.dto';
import { ReplyClaimDto } from './dto/reply-claim.dto';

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
  create(@Body() dto: CreateClaimDto, @CurrentUser('sub') claimantId: number) {
    return this.claimsService.create(dto, claimantId);
  }

  // GET /api/claims/mine
  // Declared before the ":id" routes below. Nest matches in declaration
  // order, so a literal path has to come first or "mine" would be read as an
  // id and fail in ParseIntPipe.
  @Get('mine')
  findMine(@CurrentUser('sub') claimantId: number) {
    return this.claimsService.findMine(claimantId);
  }

  // The student who found the item records whether it was actually handed
  // over. For a LOST item this is the report author; for a FOUND item it is
  // the declaration author.
  @Patch('items/:itemId/outcome')
  recordHandoffOutcome(
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: HandoffOutcomeDto,
    @CurrentUser('sub') userId: number,
  ) {
    return this.claimsService.recordHandoffOutcome(itemId, dto.outcome, userId);
  }

  // PATCH /api/claims/:id/reply
  // PATCH, not PUT: only one field changes. PUT means "replace the whole
  // resource with what I send", which would imply the client may rewrite the
  // status or the original proof.
  @Patch(':id/reply')
  reply(
    // ParseIntPipe turns "7" into 7 and rejects "abc" with a 400 before the
    // service runs. Without it the id would stay a string and the lookup
    // would silently find nothing.
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReplyClaimDto,
    @CurrentUser('sub') claimantId: number,
  ) {
    return this.claimsService.reply(id, dto, claimantId);
  }
}
