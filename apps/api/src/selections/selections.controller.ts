import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import { FastifyReply } from 'fastify';
import { SelectionDto, SelectionStateDto } from '@photopi/contracts';
import { GalleryService } from '../gallery/gallery.service';
import { SelectionService } from './selections.service';
import { SubmitSelectionDto } from './selections.dto';

@Controller('public/albums')
export class SelectionController {
  constructor(
    private readonly galleryService: GalleryService,
    private readonly selectionService: SelectionService,
  ) {}

  @Get(':token/selections')
  async getSelections(
    @Param('token') token: string,
    @Headers('x-session-id') sessionId?: string,
    @Headers('x-album-unlock-token') unlockToken?: string,
  ): Promise<SelectionStateDto> {
    const album = await this.galleryService.resolvePublicAlbum(
      token,
      unlockToken,
    );

    if (!sessionId) {
      return {
        sessionId: '',
        status: 'DRAFT',
        totalSelected: 0,
        items: [],
      };
    }

    return this.selectionService.getSessionState(album.id, sessionId);
  }

  @Put(':token/selections/:photoId')
  async selectPhoto(
    @Param('token') token: string,
    @Param('photoId') photoId: string,
    @Headers('x-session-id') sessionId: string | undefined,
    @Headers('x-album-unlock-token') unlockToken: string | undefined,
    @Res({ passthrough: true }) res: FastifyReply,
  ): Promise<SelectionDto> {
    const album = await this.galleryService.resolvePublicAlbum(
      token,
      unlockToken,
    );
    const result = await this.selectionService.selectPhoto(
      album.id,
      photoId,
      sessionId,
    );

    res.header('X-Session-Id', result.sessionId);
    return result.selection;
  }

  @Delete(':token/selections/:photoId')
  async unselectPhoto(
    @Param('token') token: string,
    @Param('photoId') photoId: string,
    @Headers('x-session-id') sessionId: string,
    @Headers('x-album-unlock-token') unlockToken?: string,
  ): Promise<{ success: boolean }> {
    const album = await this.galleryService.resolvePublicAlbum(
      token,
      unlockToken,
    );
    await this.selectionService.unselectPhoto(album.id, photoId, sessionId);
    return { success: true };
  }

  @Post(':token/selections/submit')
  async submitSelections(
    @Param('token') token: string,
    @Headers('x-session-id') sessionId: string,
    @Body() dto: SubmitSelectionDto,
    @Headers('x-album-unlock-token') unlockToken?: string,
  ) {
    const album = await this.galleryService.resolvePublicAlbum(
      token,
      unlockToken,
    );
    return this.selectionService.submitSession(
      album.id,
      sessionId,
      dto?.clientName,
      dto?.clientEmail,
    );
  }
}
