import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { AppConfig } from '@photopi/config';
import {
  IMPORT_JOB_NAME,
  IMPORT_QUEUE_NAME,
  ImportAlbumJobPayload,
} from '@photopi/contracts';
import { APP_CONFIG } from '../config/app-config.module';

@Injectable()
export class ImportQueueService implements OnModuleDestroy {
  private queue: Queue<ImportAlbumJobPayload> | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private getQueue(): Queue<ImportAlbumJobPayload> {
    if (!this.queue) {
      this.queue = new Queue<ImportAlbumJobPayload>(IMPORT_QUEUE_NAME, {
        connection: {
          host: this.config.redisHost,
          port: this.config.redisPort,
          maxRetriesPerRequest: null,
        },
      });
    }
    return this.queue;
  }

  async enqueueImport(payload: ImportAlbumJobPayload): Promise<void> {
    await this.getQueue().add(IMPORT_JOB_NAME, payload, {
      jobId: payload.importJobId,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 100,
      removeOnFail: 200,
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.queue) {
      await this.queue.close();
      this.queue = null;
    }
  }
}
