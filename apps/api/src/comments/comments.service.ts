import { Injectable, NotFoundException } from '@nestjs/common';
import { CommentDto } from '@photopi/contracts';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CommentService {
  constructor(private readonly prisma: PrismaService) {}

  async getPhotoComments(
    albumId: string,
    photoId: string,
  ): Promise<CommentDto[]> {
    const comments = await this.prisma.comment.findMany({
      where: { albumId, photoId },
      orderBy: { createdAt: 'asc' },
    });

    return comments.map((c) => ({
      id: c.id,
      albumId: c.albumId,
      photoId: c.photoId,
      sessionId: c.sessionId,
      authorType: c.authorType,
      content: c.content,
      createdAt: c.createdAt.toISOString(),
    }));
  }

  async addComment(
    albumId: string,
    photoId: string,
    content: string,
    sessionId?: string,
  ): Promise<CommentDto> {
    const comment = await this.prisma.comment.create({
      data: {
        albumId,
        photoId,
        content,
        authorType: 'client',
        sessionId: sessionId ?? null,
      },
    });

    return {
      id: comment.id,
      albumId: comment.albumId,
      photoId: comment.photoId,
      sessionId: comment.sessionId,
      authorType: comment.authorType,
      content: comment.content,
      createdAt: comment.createdAt.toISOString(),
    };
  }
}
