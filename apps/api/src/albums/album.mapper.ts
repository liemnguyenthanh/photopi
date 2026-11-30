import { Album, ImportJob, Photo } from '@photopi/database';
import {
  AlbumStatus,
  AlbumSummaryDto,
  ImportJobStatus,
  PaginatedResponse,
  PhotoDto,
} from '@photopi/contracts';
import { PrismaService } from '../prisma/prisma.service';

export type AlbumWithLatestJob = Album & {
  importJobs?: ImportJob[];
  workspace?: {
    brandName: string | null;
    brandLogoUrl: string | null;
    brandPrimaryColor: string | null;
  } | null;
};

export function toAlbumSummaryDto(album: AlbumWithLatestJob): AlbumSummaryDto {
  const latestJob = album.importJobs?.[0] ?? null;

  return {
    id: album.id,
    workspaceId: album.workspaceId,
    name: album.name,
    slug: album.slug,
    status: album.status as AlbumStatus,
    totalPhotos: album.totalPhotos,
    isPublic: album.isPublic,
    ...(album.publicToken ? { publicToken: album.publicToken } : {}),
    hasPassword: Boolean(album.passwordHash),
    expiresAt: album.expiresAt ? album.expiresAt.toISOString() : null,
    ...(album.workspace
      ? {
          branding: {
            brandName: album.workspace.brandName ?? null,
            brandLogoUrl: album.workspace.brandLogoUrl ?? null,
            brandPrimaryColor: album.workspace.brandPrimaryColor ?? null,
          },
        }
      : {}),
    importJob: latestJob
      ? {
          id: latestJob.id,
          status: latestJob.status as ImportJobStatus,
          totalFiles: latestJob.totalFiles,
          processedFiles: latestJob.processedFiles,
          failedFiles: latestJob.failedFiles,
          errorDetails: latestJob.errorDetails,
        }
      : null,
    createdAt: album.createdAt.toISOString(),
    updatedAt: album.updatedAt.toISOString(),
  };
}

export function toPhotoDto(
  photo: Photo,
  publicToken?: string,
  unlockToken?: string,
): PhotoDto {
  const baseUrl = `/api/v1/images/${photo.id}`;
  const compactImageUrl = (width: number) => {
    const params = new URLSearchParams({
      id: photo.id,
      w: String(width),
      rj: '1',
      v: String(photo.updatedAt.getTime()),
    });
    if (publicToken) params.set('token', publicToken);
    if (unlockToken) params.set('unlockToken', unlockToken);
    return `/api/v1/images?${params.toString()}`;
  };

  return {
    id: photo.id,
    albumId: photo.albumId,
    filename: photo.filename,
    mimeType: photo.mimeType,
    fileSize: photo.fileSize,
    width: photo.width,
    height: photo.height,
    urls: {
      thumbnail: compactImageUrl(300),
      grid: compactImageUrl(600),
      preview: compactImageUrl(1600),
      original: `${baseUrl}/original${
        publicToken
          ? `?token=${encodeURIComponent(publicToken)}${
              unlockToken
                ? `&unlockToken=${encodeURIComponent(unlockToken)}`
                : ''
            }`
          : ''
      }`,
    },
    createdAt: photo.createdAt.toISOString(),
  };
}

export function clampPageLimit(rawLimit?: string | number): number {
  const parsed = typeof rawLimit === 'string' ? Number(rawLimit) : rawLimit;
  if (!parsed || !Number.isFinite(parsed) || parsed < 1) {
    return 50;
  }
  return Math.min(Math.floor(parsed), 100);
}

export async function paginateAlbumPhotos(
  prisma: PrismaService,
  albumId: string,
  options: {
    cursor?: string;
    limit?: string | number;
    publicToken?: string;
    unlockToken?: string;
  },
): Promise<PaginatedResponse<PhotoDto>> {
  const limit = clampPageLimit(options.limit);
  const rows = await prisma.photo.findMany({
    where: { albumId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    ...(options.cursor
      ? {
          cursor: { id: options.cursor },
          skip: 1,
        }
      : {}),
  });

  const hasMore = rows.length > limit;
  const pageItems = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? pageItems[pageItems.length - 1].id : null;

  return {
    items: pageItems.map((photo) =>
      toPhotoDto(photo, options.publicToken, options.unlockToken),
    ),
    nextCursor,
  };
}
