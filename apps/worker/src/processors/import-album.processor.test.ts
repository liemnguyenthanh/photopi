import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type {
  ImportAlbumJobPayload,
  StorageProvider,
} from '@photopi/contracts';
import { MockStorageProvider } from '../providers/mock-storage.provider';
import {
  processImportAlbumJob,
  type ImportAlbumDatabaseClient,
} from './import-album.processor';

interface InMemoryState {
  importJob: {
    status: string;
    startedAt: Date | null;
    completedAt: Date | null;
    totalFiles: number;
    processedFiles: number;
    failedFiles: number;
    errorDetails: string | null;
  };
  album: {
    status: string;
    totalPhotos: number;
  };
  photos: Map<
    string,
    { albumId: string; sourceFileId: string; filename: string }
  >;
  importJobUpdates: Array<Record<string, unknown>>;
}

function createMockPrisma(state: InMemoryState): ImportAlbumDatabaseClient {
  return {
    importJob: {
      async update({ data }) {
        state.importJobUpdates.push(data);
        Object.assign(state.importJob, data);
        return state.importJob;
      },
    },
    photo: {
      async upsert({ where, create, update }) {
        const key = `${where.albumId_sourceFileId.albumId}:${where.albumId_sourceFileId.sourceFileId}`;
        if (state.photos.has(key)) {
          const existing = state.photos.get(key)!;
          state.photos.set(key, { ...existing, filename: update.filename });
        } else {
          state.photos.set(key, {
            albumId: create.albumId,
            sourceFileId: create.sourceFileId,
            filename: create.filename,
          });
        }
        return state.photos.get(key);
      },
    },
    album: {
      async update({ data }) {
        Object.assign(state.album, data);
        return state.album;
      },
    },
  };
}

function createInitialState(): InMemoryState {
  return {
    importJob: {
      status: 'PENDING',
      startedAt: null,
      completedAt: null,
      totalFiles: 0,
      processedFiles: 0,
      failedFiles: 0,
      errorDetails: null,
    },
    album: {
      status: 'IMPORTING',
      totalPhotos: 0,
    },
    photos: new Map(),
    importJobUpdates: [],
  };
}

const samplePayload: ImportAlbumJobPayload = {
  albumId: 'album-1',
  importJobId: 'job-1',
  workspaceId: 'ws-1',
  provider: 'google_drive',
  sourceFolderId: 'demo-folder',
};

describe('import-album.processor', () => {
  it('filters non-image files, updates progress incrementally, and marks album READY (AC-006)', async () => {
    const state = createInitialState();
    const prisma = createMockPrisma(state);
    const mockProvider = new MockStorageProvider();

    const result = await processImportAlbumJob(samplePayload, {
      prisma,
      getStorageProvider: () => mockProvider,
    });

    assert.equal(result.importedCount, 12);
    assert.equal(state.photos.size, 12);
    assert.equal(state.photos.has('album-1:mock-demo-folder-notes'), false);

    assert.equal(state.importJob.status, 'COMPLETED');
    assert.ok(state.importJob.startedAt instanceof Date);
    assert.ok(state.importJob.completedAt instanceof Date);
    assert.equal(state.importJob.totalFiles, 12);
    assert.equal(state.importJob.processedFiles, 12);

    assert.equal(state.album.status, 'READY');
    assert.equal(state.album.totalPhotos, 12);

    // Verify RUNNING transition and incremental processedFiles updates
    assert.equal(state.importJobUpdates[0].status, 'RUNNING');
    assert.ok(
      state.importJobUpdates.some((u) => u.processedFiles === 1) &&
        state.importJobUpdates.some((u) => u.processedFiles === 6) &&
        state.importJobUpdates.some((u) => u.processedFiles === 12),
    );
  });

  it('is idempotent on retry and never creates duplicate photos (AC-005)', async () => {
    const state = createInitialState();
    const prisma = createMockPrisma(state);
    const mockProvider = new MockStorageProvider();

    await processImportAlbumJob(samplePayload, {
      prisma,
      getStorageProvider: () => mockProvider,
    });
    assert.equal(state.photos.size, 12);

    // Simulate retry of the same import job
    await processImportAlbumJob(samplePayload, {
      prisma,
      getStorageProvider: () => mockProvider,
    });

    assert.equal(state.photos.size, 12);
    assert.equal(state.album.status, 'READY');
    assert.equal(state.album.totalPhotos, 12);
    assert.equal(state.importJob.status, 'COMPLETED');
  });

  it('marks ImportJob and Album as FAILED with errorDetails on error (AC-007)', async () => {
    const state = createInitialState();
    const prisma = createMockPrisma(state);

    const failingProvider: StorageProvider = {
      async validateSource() {
        return { folderId: 'demo-folder' };
      },
      async listFiles() {
        throw new Error('Google Drive API rate limit exceeded');
      },
      async getFileMetadata() {
        throw new Error('Not implemented');
      },
      async getFileStream() {
        throw new Error('Not implemented');
      },
    };

    await assert.rejects(
      () =>
        processImportAlbumJob(samplePayload, {
          prisma,
          getStorageProvider: () => failingProvider,
        }),
      /Google Drive API rate limit exceeded/,
    );

    assert.equal(state.importJob.status, 'FAILED');
    assert.equal(
      state.importJob.errorDetails,
      'Google Drive API rate limit exceeded',
    );
    assert.equal(state.album.status, 'FAILED');
  });

  it('fails import when maxPhotosPerAlbum quota is exceeded', async () => {
    const state = createInitialState();
    const prisma = createMockPrisma(state);
    prisma.subscription = {
      findUnique: async () => ({
        plan: {
          name: 'Free',
          maxPhotosPerAlbum: 5,
          maxTotalPhotos: 300,
        },
      }),
    };
    const mockProvider = new MockStorageProvider();

    await assert.rejects(
      () =>
        processImportAlbumJob(samplePayload, {
          prisma,
          getStorageProvider: () => mockProvider,
        }),
      /Photo per-album quota exceeded/,
    );

    assert.equal(state.importJob.status, 'FAILED');
    assert.equal(state.album.status, 'FAILED');
    assert.equal(state.photos.size, 5);
  });
});
