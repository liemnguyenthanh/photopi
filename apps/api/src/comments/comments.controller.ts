import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { CommentDto } from '@photopi/contracts';
import { GalleryService } from '../gallery/gallery.service';
import { CommentService } from './comments.service';
import { CreateCommentDto } from './comments.dto';

@Controller('public/albums')
export class CommentsController {
  constructor(
    private readonly galleryService: GalleryService,
    private readonly commentService: CommentService,
  ) {}

  @Get(':token/photos/:photoId/comments')
  async getPhotoComments(
    @Param('token') token: string,
    @Param('photoId') photoId: string,
    @Headers('x-album-unlock-token') unlockToken?: string,
  ): Promise<CommentDto[]> {
    const album = await this.galleryService.resolvePublicAlbum(
      token,
      unlockToken,
    );
    return this.commentService.getPhotoComments(album.id, photoId);
  }

  @Post(':token/photos/:photoId/comments')
  async addComment(
    @Param('token') token: string,
    @Param('photoId') photoId: string,
    @Body() dto: CreateCommentDto,
    @Headers('x-session-id') sessionId?: string,
    @Headers('x-album-unlock-token') unlockToken?: string,
  ): Promise<CommentDto> {
    const album = await this.galleryService.resolvePublicAlbum(
      token,
      unlockToken,
    );
    return this.commentService.addComment(
      album.id,
      photoId,
      dto.content,
      sessionId,
    );
  }
}
