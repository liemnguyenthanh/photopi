import type { Job } from 'bullmq';
import type {
  ImportAlbumJobPayload,
  StorageProvider,
} from '@photopi/contracts';
import type { Prisma } from '@photopi/database';
import { isSupportedImageMimeType } from '@photopi/shared';

export interface ImportAlbumDatabaseClient {
  importJob: {
    update(args: {
      where: { id: string };
      data: {
        status?: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
        startedAt?: Date | null;
        completedAt?: Date | null;
        totalFiles?: number;
        processedFiles?: number;
        failedFiles?: number;
        errorDetails?: string | null;
      };
    }): Promise<unknown>;
  };
  photo: {
    count?(args: {
      where: { album?: { workspaceId: string }; albumId?: string };
    }): Promise<number>;
    upsert(args: {
      where: {
        albumId_sourceFileId: {
          albumId: string;
          sourceFileId: string;
        };
      };
      create: {
        albumId: string;
        sourceFileId: string;
        sourceProvider: string;
        filename: string;
        mimeType: string;
        fileSize: number;
        width: number | null;
        height: number | null;
        checksum: string | null;
        sourceMetadata?: Prisma.InputJsonValue;
      };
      update: {
        filename: string;
        mimeType: string;
        fileSize: number;
        width: number | null;
        height: number | null;
        checksum: string | null;
        sourceMetadata?: Prisma.InputJsonValue;
      };
    }): Promise<unknown>;
  };
  album: {
    update(args: {
      where: { id: string };
      data: {
        status?: 'IMPORTING' | 'READY' | 'FAILED';
        totalPhotos?: number;
      };
    }): Promise<unknown>;
  };
  subscription?: {
    findUnique(args: {
      where: { workspaceId: string };
      include: { plan: true };
    }): Promise<{
      plan: {
        name: string;
        maxPhotosPerAlbum: number;
        maxTotalPhotos: number;
      };
    } | null>;
  };
}

const PHOTO_UPSERT_BATCH_SIZE = 20;

export interface ImportAlbumProcessorDeps {
  prisma: ImportAlbumDatabaseClient;
  getStorageProvider: (
    sourceFolderId: string,
    workspaceId?: string,
  ) => StorageProvider | Promise<StorageProvider>;
}

/**
 * Processes an album import job idempotently:
 * - Marks ImportJob as RUNNING
 * - Paginates through storage files and filters non-image MIME types
 * - Upserts photos by (albumId, sourceFileId) so retries never duplicate rows
 * - Updates ImportJob progress incrementally and finalizes Album/ImportJob status
 */
export async function processImportAlbumJob(
  payload: ImportAlbumJobPayload,
  deps: ImportAlbumProcessorDeps,
): Promise<{ importedCount: number }> {
  const { albumId, importJobId, provider, sourceFolderId } = payload;
  const { prisma, getStorageProvider } = deps;

  await prisma.importJob.update({
    where: { id: importJobId },
    data: {
      status: 'RUNNING',
      startedAt: new Date(),
      errorDetails: null,
    },
  });

  let processedFiles = 0;
  let existingAlbumPhotos = 0;
  try {
    const storageProvider = await getStorageProvider(
      sourceFolderId,
      payload.workspaceId,
    );

    const subscription = prisma.subscription
      ? await prisma.subscription.findUnique({
          where: { workspaceId: payload.workspaceId },
          include: { plan: true },
        })
      : null;

    const maxPhotosPerAlbum = subscription?.plan.maxPhotosPerAlbum ?? -1;
    const maxTotalPhotos = subscription?.plan.maxTotalPhotos ?? -1;
    existingAlbumPhotos = prisma.photo.count
      ? await prisma.photo.count({ where: { albumId } })
      : 0;
    const existingWorkspacePhotos =
      prisma.photo.count && maxTotalPhotos >= 0
        ? await prisma.photo.count({
            where: { album: { workspaceId: payload.workspaceId } },
          })
        : 0;
    const otherWorkspacePhotos = Math.max(
      0,
      existingWorkspacePhotos - existingAlbumPhotos,
    );

    let cursor: string | undefined;
    let totalFiles = 0;
    do {
      const page = await storageProvider.listFiles(sourceFolderId, cursor);
      const imageFiles = page.items.filter((item) =>
        isSupportedImageMimeType(item.mimeType),
      );

      totalFiles += imageFiles.length;
      await prisma.importJob.update({
        where: { id: importJobId },
        data: { totalFiles },
      });

      for (
        let offset = 0;
        offset < imageFiles.length;
        offset += PHOTO_UPSERT_BATCH_SIZE
      ) {
        const batch = imageFiles.slice(
          offset,
          offset + PHOTO_UPSERT_BATCH_SIZE,
        );
        let quotaError: Error | undefined;
        const allowedFiles = batch.filter(() => {
          if (maxPhotosPerAlbum >= 0 && processedFiles >= maxPhotosPerAlbum) {
            quotaError = new Error(
              `Photo per-album quota exceeded (limit ${maxPhotosPerAlbum} on ${subscription?.plan.name ?? 'current'} plan)`,
            );
            return false;
          }
          if (
            maxTotalPhotos >= 0 &&
            otherWorkspacePhotos + processedFiles >= maxTotalPhotos
          ) {
            quotaError = new Error(
              `Total workspace photo quota exceeded (limit ${maxTotalPhotos} on ${subscription?.plan.name ?? 'current'} plan)`,
            );
            return false;
          }
          processedFiles += 1;
          return true;
        });

        await Promise.all(
          allowedFiles.map(async (file) => {
            const sourceMetadata = file.metadata as
              Prisma.InputJsonValue | undefined;
            await prisma.photo.upsert({
              where: {
                albumId_sourceFileId: { albumId, sourceFileId: file.fileId },
              },
              create: {
                albumId,
                sourceFileId: file.fileId,
                sourceProvider: provider,
                filename: file.filename,
                mimeType: file.mimeType,
                fileSize: file.fileSize,
                width: file.width ?? null,
                height: file.height ?? null,
                checksum: file.checksum ?? null,
                sourceMetadata,
              },
              update: {
                filename: file.filename,
                mimeType: file.mimeType,
                fileSize: file.fileSize,
                width: file.width ?? null,
                height: file.height ?? null,
                checksum: file.checksum ?? null,
                sourceMetadata,
              },
            });
          }),
        );

        await Promise.all([
          prisma.importJob.update({
            where: { id: importJobId },
            data: { processedFiles },
          }),
          prisma.album.update({
            where: { id: albumId },
            data: {
              totalPhotos: Math.max(existingAlbumPhotos, processedFiles),
            },
          }),
        ]);
        if (quotaError) throw quotaError;
      }

      cursor = page.nextCursor;
    } while (cursor);

    await prisma.importJob.update({
      where: { id: importJobId },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        totalFiles,
        processedFiles,
      },
    });

    const actualAlbumPhotos = prisma.photo.count
      ? await prisma.photo.count({ where: { albumId } })
      : Math.max(existingAlbumPhotos, processedFiles);
    await prisma.album.update({
      where: { id: albumId },
      data: {
        status: 'READY',
        totalPhotos: actualAlbumPhotos,
      },
    });

    return { importedCount: processedFiles };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);

    const actualAlbumPhotos = prisma.photo.count
      ? await prisma.photo.count({ where: { albumId } })
      : Math.max(existingAlbumPhotos, processedFiles);
    await prisma.importJob.update({
      where: { id: importJobId },
      data: {
        status: 'FAILED',
        errorDetails: errorMessage,
      },
    });

    await prisma.album.update({
      where: { id: albumId },
      data: {
        status: 'FAILED',
        totalPhotos: actualAlbumPhotos,
      },
    });

    throw err;
  }
}

export function createImportAlbumProcessor(deps: ImportAlbumProcessorDeps) {
  return async (
    job: Job<ImportAlbumJobPayload>,
  ): Promise<{ importedCount: number }> => {
    return processImportAlbumJob(job.data, deps);
  };
}
