import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../entities/user.entity';
import { DeleteItemDto } from '../items/dto/delete-item.dto';
import { UpdateItemDto } from '../items/dto/update-item.dto';
import { AdminService } from './admin.service';
import { RejectClaimDto } from './dto/reject-claim.dto';
import { RequestCorrectionDto } from './dto/request-correction.dto';
import { RequestInfoDto } from './dto/request-info.dto';
import { WarnUserDto } from './dto/warn-user.dto';
import { ListItemsQueryDto } from './dto/list-items-query.dto';

// Both guards and the role requirement sit on the class, so a route added here
// later is protected by default. @Roles without RolesGuard in @UseGuards would
// silently do nothing, which is why they are written next to each other.
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  // GET /api/admin/items?status=PENDING
  // The moderation queue. Defaults to PENDING, which is the work to be done.
  @Get('items')
  findItems(@Query() query: ListItemsQueryDto) {
    return this.adminService.findItems(query.status ?? 'PENDING');
  }

  // PATCH /api/admin/items/:id/validate
  @Patch('items/:id/validate')
  validateItem(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.validateItem(id);
  }

  // PATCH /api/admin/items/:id
  @Patch('items/:id')
  updateItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateItemDto,
  ) {
    return this.adminService.updateItem(id, dto);
  }

  // DELETE /api/admin/items/:id
  @Delete('items/:id')
  deleteItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DeleteItemDto,
  ) {
    return this.adminService.deleteItem(id, dto);
  }

  // PATCH /api/admin/items/:id/request-correction
  // A reason is mandatory: the student has to know what to fix (US 5).
  @Patch('items/:id/request-correction')
  requestCorrection(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RequestCorrectionDto,
  ) {
    return this.adminService.requestCorrection(id, dto);
  }

  // GET /api/admin/items/:id/claims
  // Every claim on one item, side by side with the finder's private note so
  // the competing proofs can be compared against it (US 6).
  @Get('items/:id/claims')
  findItemClaims(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.findItemClaims(id);
  }

  // PATCH /api/admin/claims/:id/request-info
  @Patch('claims/:id/request-info')
  requestInfo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RequestInfoDto,
  ) {
    return this.adminService.requestInfo(id, dto);
  }

  // PATCH /api/admin/claims/:id/approve
  // Closes the item, turns down competing requests and emails the appropriate
  // contact to the approved requester. No body: the decision carries no
  // arguments.
  @Patch('claims/:id/approve')
  approveClaim(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.approveClaim(id);
  }

  // GET /api/admin/users
  // Ordered with the most rejected claims first, so the accounts worth
  // looking at are at the top without anybody having to sort.
  @Get('users')
  findUsers() {
    return this.adminService.findUsers();
  }

  // GET /api/admin/users/:id/warnings
  @Get('users/:id/warnings')
  findUserWarnings(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.findUserWarnings(id);
  }

  // POST /api/admin/users/:id/warn
  // POST, not PATCH: nothing about the account changes, a message is sent.
  @Post('users/:id/warn')
  @HttpCode(HttpStatus.OK)
  warnUser(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') adminId: number,
    @Body() dto: WarnUserDto,
  ) {
    return this.adminService.warnUser(id, adminId, dto);
  }

  // PATCH /api/admin/claims/:id/reject
  @Patch('claims/:id/reject')
  rejectClaim(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectClaimDto,
  ) {
    return this.adminService.rejectClaim(id, dto);
  }

  // Approved requests are part of the handoff history and cannot be deleted.
  @Delete('claims/:id')
  deleteClaim(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.deleteClaim(id);
  }
}
