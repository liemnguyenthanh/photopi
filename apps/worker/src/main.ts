import IORedis from 'ioredis';
import { Worker } from 'bullmq';
import { loadAppConfig } from '@photopi/config';
import {
  IMPORT_QUEUE_NAME,
  type ImportAlbumJobPayload,
} from '@photopi/contracts';
import { PrismaClient } from '@photopi/database';
import { createImportAlbumProcessor } from './processors/import-album.processor';
import { createStorageProvider } from './providers/storage-provider.factory';

async function bootstrap(): Promise<void> {
  const config = loadAppConfig();
  const prisma = new PrismaClient();
  const connection = new IORedis({
    host: config.redisHost,
    port: config.redisPort,
    maxRetriesPerRequest: null,
  });

  const processor = createImportAlbumProcessor({
    prisma,
    getStorageProvider: (sourceFolderId, workspaceId) =>
      createStorageProvider(config, sourceFolderId, { prisma, workspaceId }),
  });

  const worker = new Worker<ImportAlbumJobPayload>(
    IMPORT_QUEUE_NAME,
    processor,
    {
      connection,
      concurrency: 2,
    },
  );

  worker.on('ready', () => {
    console.log(
      `[worker] Listening on queue "${IMPORT_QUEUE_NAME}" (storageMode=${config.storageMode})`,
    );
  });

  worker.on('completed', (job, result) => {
    console.log(
      `[worker] Job ${job.id} completed: imported ${result.importedCount} photos`,
    );
  });

  worker.on('failed', (job, err) => {
    console.error(
      `[worker] Job ${job?.id ?? 'unknown'} failed: ${err.message}`,
    );
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[worker] Received ${signal}, shutting down gracefully...`);

    try {
      await worker.close();
      await connection.quit();
      await prisma.$disconnect();
      process.exit(0);
    } catch (err) {
      console.error('[worker] Error during shutdown:', err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void bootstrap();
