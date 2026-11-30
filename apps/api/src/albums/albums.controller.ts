import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  AlbumSummaryDto,
  PaginatedResponse,
  PhotoDto,
  SelectionSessionDto,
} from '@photopi/contracts';
import { FastifyReply } from 'fastify';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AuthenticatedUser,
  JwtAuthGuard,
} from '../common/guards/jwt-auth.guard';
import { SelectionService } from '../selections/selections.service';
import { CreateAlbumDto, UpdateAlbumDto } from './albums.dto';
import { AlbumsService, ShareAlbumResponse } from './albums.service';

@UseGuards(JwtAuthGuard)
@Controller('albums')
export class AlbumsController {
  constructor(
    private readonly albumsService: AlbumsService,
    private readonly selectionService: SelectionService,
  ) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAlbumDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<AlbumSummaryDto> {
    return this.albumsService.createAlbum(user.id, dto, idempotencyKey);
  }

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('workspaceId') workspaceId?: string,
  ): Promise<AlbumSummaryDto[]> {
    return this.albumsService.listAlbums(user.id, workspaceId);
  }

  @Get(':albumId')
  getOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
  ): Promise<AlbumSummaryDto> {
    return this.albumsService.getAlbum(user.id, albumId);
  }

  @Patch(':albumId')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
    @Body() dto: UpdateAlbumDto,
  ): Promise<AlbumSummaryDto> {
    return this.albumsService.updateAlbum(user.id, albumId, dto);
  }

  @Post(':albumId/share')
  share(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
  ): Promise<ShareAlbumResponse> {
    return this.albumsService.shareAlbum(user.id, albumId);
  }

  @Get(':albumId/photos')
  listPhotos(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ): Promise<PaginatedResponse<PhotoDto>> {
    return this.albumsService.listAlbumPhotos(user.id, albumId, cursor, limit);
  }

  @Post(':albumId/import/retry')
  retryImport(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
  ): Promise<AlbumSummaryDto> {
    return this.albumsService.retryImport(user.id, albumId);
  }

  @Get(':albumId/selections')
  listSessions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
  ): Promise<SelectionSessionDto[]> {
    return this.selectionService.listAlbumSessions(albumId, user.id);
  }

  @Get(':albumId/selections/export')
  async exportSelections(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
    @Query('format') format = 'json',
    @Res({ passthrough: true }) res: FastifyReply,
  ): Promise<void> {
    const result = await this.selectionService.exportSelections(
      albumId,
      format,
      user.id,
    );
    res.header('Content-Type', result.contentType);
    res.header(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.send(result.data);
  }
}
