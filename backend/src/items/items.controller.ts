import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ItemsService } from './items.service';
import { CreateItemDto } from './dto/create-item.dto';
import { DeleteItemDto } from './dto/delete-item.dto';
import { SearchItemsDto } from './dto/search-items.dto';
import { UpdateItemDto } from './dto/update-item.dto';
import { PHOTO_REPLACEMENT_UPLOAD, PHOTO_UPLOAD } from './upload.config';

@Controller('items')
export class ItemsController {
  constructor(private readonly itemsService: ItemsService) {}

  // GET /api/items?q=&category=&type=
  // Public on purpose: somebody who lost their card has to be able to look
  // before they create an account.
  @Get()
  search(@Query() query: SearchItemsDto) {
    return this.itemsService.search(query);
  }

  // Declared before the ":id" route below, or "mine" would be read as an id
  // and fail in ParseIntPipe.
  @Get('mine')
  @UseGuards(JwtAuthGuard)
  findMine(@CurrentUser('sub') userId: number) {
    return this.itemsService.findMine(userId);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.itemsService.findOne(id);
  }

  // POST /api/items — multipart/form-data, text fields plus the pictures.
  // The interceptor writes the files to disk before the handler runs, which
  // is why the service deletes them again when it rejects the request.
  @Post()
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FilesInterceptor('photos', 6, PHOTO_UPLOAD))
  create(
    @Body() dto: CreateItemDto,
    @UploadedFiles() files: Express.Multer.File[],
    @CurrentUser('sub') userId: number,
  ) {
    return this.itemsService.create(dto, files ?? [], userId);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateItemDto,
    @CurrentUser('sub') userId: number,
  ) {
    return this.itemsService.update(id, dto, userId);
  }

  @Patch(':id/photos')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FilesInterceptor('photos', 6, PHOTO_REPLACEMENT_UPLOAD))
  replacePhotos(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFiles() files: Express.Multer.File[],
    @CurrentUser('sub') userId: number,
  ) {
    return this.itemsService.replacePhotos(id, files ?? [], userId);
  }

  // A body on DELETE is unusual but correct here: withdrawing a declaration
  // requires a reason, and the reason is data, not an identifier.
  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DeleteItemDto,
    @CurrentUser('sub') userId: number,
  ) {
    return this.itemsService.remove(id, dto, userId);
  }
}
