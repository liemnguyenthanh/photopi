import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { AppConfig } from '@photopi/config';
import {
  AlbumSummaryDto,
  PaginatedResponse,
  PhotoDto,
  UnlockAlbumResponse,
} from '@photopi/contracts';
import { hashPublicToken } from '@photopi/shared';
import {
  AlbumWithLatestJob,
  paginateAlbumPhotos,
  toAlbumSummaryDto,
} from '../albums/album.mapper';
import { APP_CONFIG } from '../config/app-config.module';
import { PrismaService } from '../prisma/prisma.service';

export function verifyAlbumUnlockToken(
  unlockToken: string | undefined,
  albumId: string,
  jwtSecret: string,
): boolean {
  if (!unlockToken) return false;
  try {
    const payload = jwt.verify(unlockToken, jwtSecret) as {
      type?: string;
      albumId?: string;
    };
    return payload?.type === 'album_unlock' && payload?.albumId === albumId;
  } catch {
    return false;
  }
}

@Injectable()
export class GalleryService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async getPublicAlbum(
    token: string,
    unlockToken?: string,
  ): Promise<AlbumSummaryDto> {
    const album = await this.resolvePublicAlbum(token, unlockToken, {
      includeWorkspace: true,
    });
    return toAlbumSummaryDto(album);
  }

  async listPublicPhotos(
    token: string,
    cursor?: string,
    limit?: string,
    unlockToken?: string,
  ): Promise<PaginatedResponse<PhotoDto>> {
    const album = await this.resolvePublicAlbum(token, unlockToken);
    return paginateAlbumPhotos(this.prisma, album.id, {
      cursor,
      limit,
      publicToken: token,
      unlockToken,
    });
  }

  async unlockPublicAlbum(
    token: string,
    password: string,
  ): Promise<UnlockAlbumResponse> {
    const album = await this.resolvePublicAlbum(token, undefined, {
      skipPasswordCheck: true,
    });

    if (album.passwordHash) {
      const valid = await bcrypt.compare(password, album.passwordHash);
      if (!valid) {
        throw new UnauthorizedException('Invalid album password');
      }
    }

    const unlockToken = jwt.sign(
      { type: 'album_unlock', albumId: album.id },
      this.config.jwtSecret,
      { expiresIn: '24h' },
    );

    return { unlockToken, expiresIn: 86400 };
  }

  async resolvePublicAlbum(
    token: string,
    unlockToken?: string,
    options?: { skipPasswordCheck?: boolean; includeWorkspace?: boolean },
  ): Promise<AlbumWithLatestJob> {
    const trimmed = token?.trim();
    if (!trimmed) {
      throw new NotFoundException('Album not found');
    }

    const tokenHash = hashPublicToken(trimmed);
    const album = (await this.prisma.album.findUnique({
      where: { publicTokenHash: tokenHash },
      ...(options?.includeWorkspace ? { include: { workspace: true } } : {}),
    })) as AlbumWithLatestJob | null;

    if (!album) {
      throw new NotFoundException('Album not found');
    }

    if (!album.isPublic) {
      throw new ForbiddenException('This album is private');
    }

    if (album.expiresAt && album.expiresAt <= new Date()) {
      throw new ForbiddenException('This share link has expired');
    }

    if (
      !options?.skipPasswordCheck &&
      album.passwordHash &&
      !verifyAlbumUnlockToken(unlockToken, album.id, this.config.jwtSecret)
    ) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        message: 'Album password required',
        details: {
          code: 'ALBUM_PASSWORD_REQUIRED',
          albumName: album.name,
          branding: album.workspace
            ? {
                brandName: album.workspace.brandName ?? null,
                brandLogoUrl: album.workspace.brandLogoUrl ?? null,
                brandPrimaryColor: album.workspace.brandPrimaryColor ?? null,
              }
            : null,
        },
      });
    }

    return album;
  }
}
