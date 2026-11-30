import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import { Readable } from 'stream';
import { AppConfig } from '@photopi/config';
import { ImageVariant, StorageProvider } from '@photopi/contracts';
import { hashPublicToken } from '@photopi/shared';
import {
  extractBearerToken,
  verifyJwtToken,
} from '../common/guards/jwt-auth.guard';
import { APP_CONFIG } from '../config/app-config.module';
import { verifyAlbumUnlockToken } from '../gallery/gallery.service';
import { IntegrationsService } from '../integrations/integrations.service';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import {
  GoogleDriveStorageProvider,
  MockStorageProvider,
} from './storage.provider';

const VARIANT_WIDTHS: Record<Exclude<ImageVariant, 'original'>, number> = {
  thumbnail: 300,
  grid: 600,
  preview: 1600,
};

export interface DeliveredImage {
  buffer: Buffer;
  contentType: string;
  etag: string;
  cacheControl: string;
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

@Injectable()
export class ImageDeliveryService {
  private readonly storageProvider: StorageProvider;

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspacesService: WorkspacesService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() private readonly integrationsService?: IntegrationsService,
  ) {
    this.storageProvider =
      config.storageMode === 'google_drive'
        ? new GoogleDriveStorageProvider(config.googleDriveApiKey)
        : new MockStorageProvider();
  }

  async getImage(params: {
    photoId: string;
    variant: string;
    authHeader?: string;
    publicToken?: string;
    unlockToken?: string;
  }): Promise<DeliveredImage> {
    if (!this.isValidVariant(params.variant)) {
      throw new BadRequestException(
        `Unsupported image variant: ${params.variant}`,
      );
    }
    const variant = params.variant;

    const photo = await this.prisma.photo.findUnique({
      where: { id: params.photoId },
      include: { album: true },
    });

    if (!photo) {
      throw new NotFoundException('Photo not found');
    }

    const isPublicAccess = await this.authorizeAccess({
      albumId: photo.album.id,
      workspaceId: photo.album.workspaceId,
      albumIsPublic: photo.album.isPublic,
      albumPublicTokenHash: photo.album.publicTokenHash,
      albumPasswordHash: photo.album.passwordHash,
      albumExpiresAt: photo.album.expiresAt,
      authHeader: params.authHeader,
      publicToken: params.publicToken,
      unlockToken: params.unlockToken,
    });

    const etag = `"${photo.id}-${variant}"`;
    const cacheControl = isPublicAccess
      ? 'public, max-age=2592000, s-maxage=2592000, immutable'
      : 'private, max-age=3600';
    const contentType = variant === 'original' ? photo.mimeType : 'image/webp';

    const cachePath = this.getCachePath(photo.id, variant);
    try {
      const cached = await fs.readFile(cachePath);
      return { buffer: cached, contentType, etag, cacheControl };
    } catch {
      // Cache miss — fetch and process below
    }

    const driveThumbnail =
      variant === 'thumbnail'
        ? await this.loadDriveThumbnailBuffer(
            photo.sourceFileId,
            photo.album.workspaceId,
            photo.sourceMetadata,
          )
        : null;
    const sourceBuffer =
      driveThumbnail ??
      (await this.loadOriginalBuffer(
        photo.id,
        photo.sourceFileId,
        photo.album.workspaceId,
      ));

    const outputBuffer =
      variant === 'original'
        ? sourceBuffer
        : await sharp(sourceBuffer)
            .rotate()
            .resize({
              width: VARIANT_WIDTHS[variant],
              withoutEnlargement: true,
            })
            .webp({ quality: 82 })
            .toBuffer();

    await fs.mkdir(path.dirname(cachePath), { recursive: true });
    await fs.writeFile(cachePath, outputBuffer);

    return {
      buffer: outputBuffer,
      contentType,
      etag,
      cacheControl,
    };
  }

  private async authorizeAccess(input: {
    albumId: string;
    workspaceId: string;
    albumIsPublic: boolean;
    albumPublicTokenHash: string | null;
    albumPasswordHash: string | null;
    albumExpiresAt: Date | null;
    authHeader?: string;
    publicToken?: string;
    unlockToken?: string;
  }): Promise<boolean> {
    const bearer = extractBearerToken(input.authHeader);
    if (bearer) {
      const user = verifyJwtToken(bearer, this.config.jwtSecret);
      await this.workspacesService.assertMembership(user.id, input.workspaceId);
      return false;
    }

    const token = input.publicToken?.trim();
    if (token) {
      if (!input.albumIsPublic || !input.albumPublicTokenHash) {
        throw new ForbiddenException('This album is private');
      }
      if (input.albumExpiresAt && input.albumExpiresAt <= new Date()) {
        throw new ForbiddenException('This share link has expired');
      }
      if (hashPublicToken(token) !== input.albumPublicTokenHash) {
        throw new ForbiddenException('Invalid public album token');
      }
      if (
        input.albumPasswordHash &&
        !verifyAlbumUnlockToken(
          input.unlockToken,
          input.albumId,
          this.config.jwtSecret,
        )
      ) {
        throw new ForbiddenException('Album password required');
      }
      // Unlock tokens are user-specific and expire; never place password-protected
      // album images in a shared CDN cache.
      return !input.albumPasswordHash;
    }

    throw new UnauthorizedException(
      'Bearer token or public album token is required',
    );
  }

  private async loadOriginalBuffer(
    photoId: string,
    sourceFileId: string,
    workspaceId: string,
  ): Promise<Buffer> {
    const originalCachePath = this.getCachePath(photoId, 'original');
    try {
      return await fs.readFile(originalCachePath);
    } catch {
      const provider =
        this.config.storageMode === 'google_drive' && this.integrationsService
          ? new GoogleDriveStorageProvider(this.config.googleDriveApiKey, () =>
              this.integrationsService!.getValidAccessToken(workspaceId),
            )
          : this.storageProvider;
      const stream = await provider.getFileStream(sourceFileId);
      const buffer = await streamToBuffer(stream);
      await fs.mkdir(path.dirname(originalCachePath), { recursive: true });
      await fs.writeFile(originalCachePath, buffer);
      return buffer;
    }
  }

  private async loadDriveThumbnailBuffer(
    sourceFileId: string,
    workspaceId: string,
    sourceMetadata: unknown,
  ): Promise<Buffer | null> {
    if (this.config.storageMode !== 'google_drive') return null;

    try {
      const provider = this.integrationsService
        ? new GoogleDriveStorageProvider(this.config.googleDriveApiKey, () =>
            this.integrationsService!.getValidAccessToken(workspaceId),
          )
        : new GoogleDriveStorageProvider(this.config.googleDriveApiKey);
      const metadata =
        sourceMetadata &&
        typeof sourceMetadata === 'object' &&
        !Array.isArray(sourceMetadata)
          ? (sourceMetadata as Record<string, unknown>)
          : {};
      const thumbnailLink =
        typeof metadata.thumbnailLink === 'string'
          ? metadata.thumbnailLink
          : undefined;
      const stream = await provider.getThumbnailStream(
        sourceFileId,
        thumbnailLink,
      );
      return stream ? await streamToBuffer(stream) : null;
    } catch {
      // Some Drive files have no generated thumbnail. Fall back to the source.
      return null;
    }
  }

  private getCachePath(photoId: string, variant: ImageVariant): string {
    const filename = variant === 'original' ? 'original' : `${variant}.webp`;
    return path.join(this.config.imageCacheDir, photoId, filename);
  }

  private isValidVariant(value: string): value is ImageVariant {
    return (
      value === 'thumbnail' ||
      value === 'grid' ||
      value === 'preview' ||
      value === 'original'
    );
  }
}
