import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { Prisma } from '@photopi/database';
import {
  AlbumSummaryDto,
  PaginatedResponse,
  PhotoDto,
} from '@photopi/contracts';
import {
  extractGoogleDriveFolderId,
  generatePublicToken,
  hashPublicToken,
  slugify,
} from '@photopi/shared';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { CreateAlbumDto, UpdateAlbumDto } from './albums.dto';
import { paginateAlbumPhotos, toAlbumSummaryDto } from './album.mapper';
import { ImportQueueService } from './import-queue.service';

export interface ShareAlbumResponse {
  publicToken: string;
  publicUrl: string;
}

@Injectable()
export class AlbumsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspacesService: WorkspacesService,
    private readonly importQueue: ImportQueueService,
  ) {}

  async createAlbum(
    userId: string,
    dto: CreateAlbumDto,
    idempotencyKey?: string,
  ): Promise<AlbumSummaryDto> {
    const trimmedName = dto.name?.trim() ?? '';
    if (!trimmedName) {
      throw new BadRequestException('Album name is required');
    }

    const folderUrl = dto.source?.folderUrl?.trim() ?? '';
    const sourceFolderId = extractGoogleDriveFolderId(folderUrl);
    if (!sourceFolderId) {
      throw new BadRequestException('Invalid Google Drive folder URL');
    }

    const workspaceId = await this.workspacesService.resolveWorkspaceId(
      userId,
      dto.workspaceId,
    );

    const normalizedKey = idempotencyKey?.trim() || undefined;
    if (normalizedKey) {
      const existing = await this.findByIdempotencyKey(
        workspaceId,
        normalizedKey,
      );
      if (existing) {
        return toAlbumSummaryDto(existing);
      }
    }

    const slug = `${slugify(trimmedName)}-${randomBytes(3).toString('hex')}`;

    try {
      const { album, importJob } = await this.prisma.$transaction(
        async (tx) => {
          const createdAlbum = await tx.album.create({
            data: {
              workspaceId,
              name: trimmedName,
              slug,
              sourceProvider: dto.source.provider,
              sourceFolderId,
              idempotencyKey: normalizedKey ?? null,
              status: 'IMPORTING',
              createdBy: userId,
            },
          });

          const createdJob = await tx.importJob.create({
            data: {
              albumId: createdAlbum.id,
              provider: dto.source.provider,
              status: 'PENDING',
            },
          });

          return { album: createdAlbum, importJob: createdJob };
        },
      );

      try {
        await this.importQueue.enqueueImport({
          albumId: album.id,
          importJobId: importJob.id,
          workspaceId,
          provider: dto.source.provider,
          sourceFolderId,
        });
      } catch (error) {
        const errorDetails =
          error instanceof Error ? error.message : String(error);
        await Promise.all([
          this.prisma.importJob.update({
            where: { id: importJob.id },
            data: { status: 'FAILED', errorDetails },
          }),
          this.prisma.album.update({
            where: { id: album.id },
            data: { status: 'FAILED' },
          }),
        ]);
        throw error;
      }

      return toAlbumSummaryDto({ ...album, importJobs: [importJob] });
    } catch (error) {
      if (
        normalizedKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.findByIdempotencyKey(
          workspaceId,
          normalizedKey,
        );
        if (existing) {
          return toAlbumSummaryDto(existing);
        }
      }
      throw error;
    }
  }

  async listAlbums(
    userId: string,
    workspaceId?: string,
  ): Promise<AlbumSummaryDto[]> {
    const resolvedWorkspaceId = await this.workspacesService.resolveWorkspaceId(
      userId,
      workspaceId,
    );

    const albums = await this.prisma.album.findMany({
      where: { workspaceId: resolvedWorkspaceId },
      include: {
        importJobs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return albums.map(toAlbumSummaryDto);
  }

  async getAlbum(userId: string, albumId: string): Promise<AlbumSummaryDto> {
    const album = await this.prisma.album.findUnique({
      where: { id: albumId },
      include: {
        importJobs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!album) {
      throw new NotFoundException('Album not found');
    }

    await this.workspacesService.assertMembership(userId, album.workspaceId);
    return toAlbumSummaryDto(album);
  }

  async updateAlbum(
    userId: string,
    albumId: string,
    dto: UpdateAlbumDto,
  ): Promise<AlbumSummaryDto> {
    const album = await this.prisma.album.findUnique({
      where: { id: albumId },
    });

    if (!album) {
      throw new NotFoundException('Album not found');
    }

    await this.workspacesService.assertMembership(userId, album.workspaceId);

    const data: Prisma.AlbumUpdateInput = {};

    if (dto.name !== undefined) {
      const trimmedName = dto.name.trim();
      if (!trimmedName) {
        throw new BadRequestException('Album name cannot be empty');
      }
      data.name = trimmedName;
    }

    if (dto.isPublic !== undefined) {
      data.isPublic = dto.isPublic;
      if (dto.isPublic && !album.publicTokenHash) {
        const publicToken = generatePublicToken();
        data.publicToken = publicToken;
        data.publicTokenHash = hashPublicToken(publicToken);
      }
    }

    if (dto.password !== undefined) {
      if (dto.password === null || dto.password.trim() === '') {
        data.passwordHash = null;
      } else {
        data.passwordHash = await bcrypt.hash(dto.password, 10);
      }
    }

    if (dto.expiresAt !== undefined) {
      if (dto.expiresAt === null || dto.expiresAt === '') {
        data.expiresAt = null;
      } else {
        const date = new Date(dto.expiresAt);
        if (Number.isNaN(date.getTime())) {
          throw new BadRequestException('Invalid expiresAt date');
        }
        data.expiresAt = date;
      }
    }

    const updatedAlbum = await this.prisma.album.update({
      where: { id: album.id },
      data,
      include: {
        importJobs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    return toAlbumSummaryDto(updatedAlbum);
  }

  async shareAlbum(
    userId: string,
    albumId: string,
  ): Promise<ShareAlbumResponse> {
    const album = await this.prisma.album.findUnique({
      where: { id: albumId },
    });

    if (!album) {
      throw new NotFoundException('Album not found');
    }

    await this.workspacesService.assertMembership(userId, album.workspaceId);

    const publicToken = generatePublicToken();
    const publicTokenHash = hashPublicToken(publicToken);

    await this.prisma.album.update({
      where: { id: albumId },
      data: {
        isPublic: true,
        publicToken,
        publicTokenHash,
      },
    });

    const appUrl = process.env.APP_URL ?? 'http://localhost:3000';
    return {
      publicToken,
      publicUrl: `${appUrl.replace(/\/$/, '')}/gallery/${publicToken}`,
    };
  }

  async listAlbumPhotos(
    userId: string,
    albumId: string,
    cursor?: string,
    limit?: string,
  ): Promise<PaginatedResponse<PhotoDto>> {
    const album = await this.prisma.album.findUnique({
      where: { id: albumId },
      select: { id: true, workspaceId: true },
    });

    if (!album) {
      throw new NotFoundException('Album not found');
    }

    await this.workspacesService.assertMembership(userId, album.workspaceId);

    return paginateAlbumPhotos(this.prisma, album.id, { cursor, limit });
  }

  async retryImport(userId: string, albumId: string): Promise<AlbumSummaryDto> {
    const album = await this.prisma.album.findUnique({
      where: { id: albumId },
    });

    if (!album) {
      throw new NotFoundException('Album not found');
    }

    await this.workspacesService.assertMembership(userId, album.workspaceId);

    const { updatedAlbum, importJob } = await this.prisma.$transaction(
      async (tx) => {
        const nextAlbum = await tx.album.update({
          where: { id: album.id },
          data: { status: 'IMPORTING' },
        });

        const nextJob = await tx.importJob.create({
          data: {
            albumId: album.id,
            provider: album.sourceProvider,
            status: 'PENDING',
          },
        });

        return { updatedAlbum: nextAlbum, importJob: nextJob };
      },
    );

    try {
      await this.importQueue.enqueueImport({
        albumId: album.id,
        importJobId: importJob.id,
        workspaceId: album.workspaceId,
        provider: album.sourceProvider as 'google_drive',
        sourceFolderId: album.sourceFolderId,
      });
    } catch (error) {
      const errorDetails =
        error instanceof Error ? error.message : String(error);
      await Promise.all([
        this.prisma.importJob.update({
          where: { id: importJob.id },
          data: { status: 'FAILED', errorDetails },
        }),
        this.prisma.album.update({
          where: { id: album.id },
          data: { status: 'FAILED' },
        }),
      ]);
      throw error;
    }

    return toAlbumSummaryDto({ ...updatedAlbum, importJobs: [importJob] });
  }

  private findByIdempotencyKey(workspaceId: string, idempotencyKey: string) {
    return this.prisma.album.findUnique({
      where: {
        workspaceId_idempotencyKey: {
          workspaceId,
          idempotencyKey,
        },
      },
      include: {
        importJobs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
  }
}
