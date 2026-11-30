import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  AlbumSummaryDto,
  PaginatedResponse,
  PhotoDto,
  UnlockAlbumResponse,
} from '@photopi/contracts';
import { UnlockAlbumDto } from './gallery.dto';
import { GalleryService } from './gallery.service';

@Controller('public/albums')
export class GalleryController {
  constructor(private readonly galleryService: GalleryService) {}

  @Post(':token/unlock')
  unlockAlbum(
    @Param('token') token: string,
    @Body() dto: UnlockAlbumDto,
  ): Promise<UnlockAlbumResponse> {
    return this.galleryService.unlockPublicAlbum(token, dto.password);
  }

  @Get(':token')
  getAlbum(
    @Param('token') token: string,
    @Headers('x-album-unlock-token') unlockToken?: string,
  ): Promise<AlbumSummaryDto> {
    return this.galleryService.getPublicAlbum(token, unlockToken);
  }

  @Get(':token/photos')
  listPhotos(
    @Param('token') token: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Headers('x-album-unlock-token') unlockToken?: string,
  ): Promise<PaginatedResponse<PhotoDto>> {
    return this.galleryService.listPublicPhotos(
      token,
      cursor,
      limit,
      unlockToken,
    );
  }
}
