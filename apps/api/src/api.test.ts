import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AppConfig } from '@photopi/config';
import { hashPublicToken } from '@photopi/shared';
import { AuthService } from './auth/auth.service';
import { AlbumsService } from './albums/albums.service';
import { GalleryService } from './gallery/gallery.service';
import { ImageDeliveryService } from './image-delivery/image-delivery.service';
import { verifyJwtToken } from './common/guards/jwt-auth.guard';
import { PrismaService } from './prisma/prisma.service';
import { WorkspacesService } from './workspaces/workspaces.service';
import { ImportQueueService } from './albums/import-queue.service';
import { SelectionService } from './selections/selections.service';
import { CommentService } from './comments/comments.service';

const testConfig: AppConfig = {
  databaseUrl: 'postgresql://localhost/test',
  redisHost: 'localhost',
  redisPort: 6379,
  jwtSecret: 'test-jwt-secret',
  jwtExpiresIn: '1h',
  apiPort: 3001,
  storageMode: 'mock',
  imageCacheDir: path.join(os.tmpdir(), 'photopi-test-cache'),
};

describe('AuthService', () => {
  it('registers a user with a default workspace and verifies JWT', async () => {
    const now = new Date();
    const mockPrisma = {
      user: {
        findUnique: async () => null,
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          user: {
            create: async (args: {
              data: { email: string; name: string };
            }) => ({
              id: 'user_1',
              email: args.data.email,
              name: args.data.name,
              avatarUrl: null,
            }),
          },
          workspace: {
            create: async (args: { data: { name: string; slug: string } }) => ({
              id: 'ws_1',
              name: args.data.name,
              slug: args.data.slug,
              createdAt: now,
            }),
          },
        }),
    } as unknown as PrismaService;

    const authService = new AuthService(mockPrisma, testConfig);
    const res = await authService.register({
      email: 'Test@Example.com',
      password: 'password123',
      name: 'Alice',
    });

    assert.equal(res.user.email, 'test@example.com');
    assert.equal(res.workspace?.role, 'OWNER');
    const decoded = verifyJwtToken(res.accessToken, testConfig.jwtSecret);
    assert.equal(decoded.id, 'user_1');
    assert.equal(decoded.email, 'test@example.com');
  });

  it('rejects duplicate email registration', async () => {
    const mockPrisma = {
      user: {
        findUnique: async () => ({ id: 'existing' }),
      },
    } as unknown as PrismaService;

    const authService = new AuthService(mockPrisma, testConfig);
    await assert.rejects(
      () =>
        authService.register({
          email: 'dup@example.com',
          password: 'password123',
          name: 'Bob',
        }),
      ConflictException,
    );
  });
});

describe('AlbumsService validation & idempotency (AC-001, AC-002, AC-008)', () => {
  const mockWorkspaces = {
    resolveWorkspaceId: async () => 'ws_1',
    assertMembership: async () => undefined,
  } as unknown as WorkspacesService;

  it('AC-001: rejects album creation when name is missing or whitespace', async () => {
    const mockPrisma = {} as unknown as PrismaService;
    const mockQueue = {} as unknown as ImportQueueService;
    const service = new AlbumsService(mockPrisma, mockWorkspaces, mockQueue);

    await assert.rejects(
      () =>
        service.createAlbum('user_1', {
          name: '   ',
          source: {
            provider: 'google_drive',
            folderUrl: 'https://drive.google.com/drive/folders/abc1234567890',
          },
        }),
      BadRequestException,
    );
  });

  it('AC-002: rejects album creation when Google Drive folder URL is invalid', async () => {
    const mockPrisma = {} as unknown as PrismaService;
    const mockQueue = {} as unknown as ImportQueueService;
    const service = new AlbumsService(mockPrisma, mockWorkspaces, mockQueue);

    await assert.rejects(
      () =>
        service.createAlbum('user_1', {
          name: 'Wedding',
          source: {
            provider: 'google_drive',
            folderUrl: 'https://example.com/not-drive',
          },
        }),
      BadRequestException,
    );
  });

  it('AC-008: returns existing album for repeated Idempotency-Key without re-enqueueing', async () => {
    const now = new Date();
    let enqueueCount = 0;
    let createCount = 0;

    const existingAlbum = {
      id: 'alb_existing',
      workspaceId: 'ws_1',
      name: 'Wedding',
      slug: 'wedding-abc123',
      status: 'IMPORTING',
      totalPhotos: 0,
      isPublic: false,
      createdAt: now,
      updatedAt: now,
      importJobs: [
        {
          id: 'job_1',
          status: 'PENDING',
          totalFiles: 0,
          processedFiles: 0,
          failedFiles: 0,
          errorDetails: null,
        },
      ],
    };

    const mockPrisma = {
      album: {
        findUnique: async () => existingAlbum,
      },
      $transaction: async () => {
        createCount += 1;
        throw new Error('Should not create duplicate album');
      },
    } as unknown as PrismaService;

    const mockQueue = {
      enqueueImport: async () => {
        enqueueCount += 1;
      },
    } as unknown as ImportQueueService;

    const service = new AlbumsService(mockPrisma, mockWorkspaces, mockQueue);
    const result = await service.createAlbum(
      'user_1',
      {
        name: 'Wedding',
        source: {
          provider: 'google_drive',
          folderUrl: 'mock://wedding-folder',
        },
      },
      'idem-key-1',
    );

    assert.equal(result.id, 'alb_existing');
    assert.equal(createCount, 0);
    assert.equal(enqueueCount, 0);
  });
});

describe('GalleryService & ImageDeliveryService private access rejection (AC-013)', () => {
  it('AC-013: rejects access to a private album via public token', async () => {
    const token = 'secret-share-token';
    const mockPrisma = {
      album: {
        findUnique: async () => ({
          id: 'alb_1',
          workspaceId: 'ws_1',
          name: 'Private Shoot',
          slug: 'private-shoot',
          status: 'READY',
          totalPhotos: 5,
          isPublic: false,
          publicTokenHash: hashPublicToken(token),
          expiresAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    } as unknown as PrismaService;

    const galleryService = new GalleryService(mockPrisma, testConfig);

    await assert.rejects(
      () => galleryService.getPublicAlbum(token),
      ForbiddenException,
    );
  });

  it('AC-013: rejects unknown public token with NotFoundException', async () => {
    const mockPrisma = {
      album: {
        findUnique: async () => null,
      },
    } as unknown as PrismaService;

    const galleryService = new GalleryService(mockPrisma, testConfig);
    await assert.rejects(
      () => galleryService.getPublicAlbum('unknown-token'),
      NotFoundException,
    );
  });

  it('AC-013: ImageDeliveryService rejects unauthenticated requests and private album tokens, and serves valid resized webp', async () => {
    const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'photopi-img-'));
    const token = 'valid-public-token';
    let isPublic = false;

    const mockPrisma = {
      photo: {
        findUnique: async () => ({
          id: 'photo_1',
          albumId: 'alb_1',
          sourceFileId: 'mock_file_1',
          mimeType: 'image/jpeg',
          album: {
            workspaceId: 'ws_1',
            isPublic,
            publicTokenHash: hashPublicToken(token),
            expiresAt: null,
          },
        }),
      },
    } as unknown as PrismaService;

    const mockWorkspaces = {
      assertMembership: async () => undefined,
    } as unknown as WorkspacesService;

    const service = new ImageDeliveryService(mockPrisma, mockWorkspaces, {
      ...testConfig,
      imageCacheDir: cacheDir,
    });

    await assert.rejects(
      () =>
        service.getImage({
          photoId: 'photo_1',
          variant: 'thumbnail',
        }),
      UnauthorizedException,
    );

    await assert.rejects(
      () =>
        service.getImage({
          photoId: 'photo_1',
          variant: 'thumbnail',
          publicToken: token,
        }),
      ForbiddenException,
    );

    isPublic = true;
    const delivered = await service.getImage({
      photoId: 'photo_1',
      variant: 'thumbnail',
      publicToken: token,
    });

    assert.equal(delivered.contentType, 'image/webp');
    assert.equal(delivered.etag, '"photo_1-thumbnail"');
    assert.ok(delivered.buffer.length > 0);

    await fs.rm(cacheDir, { recursive: true, force: true });
  });
});

describe('SelectionService', () => {
  const mockWorkspaces = {
    assertMembership: async () => undefined,
  } as unknown as WorkspacesService;

  const mockGallery = {} as unknown as GalleryService;

  it('selectPhoto creates a session when no sessionId provided', async () => {
    const now = new Date();
    const createdSession = {
      id: 'sess_new',
      albumId: 'alb_1',
      status: 'DRAFT',
      clientName: null,
      clientEmail: null,
      submittedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const createdSelection = {
      id: 'sel_1',
      sessionId: 'sess_new',
      photoId: 'photo_1',
      status: 'SELECTED',
      createdAt: now,
      updatedAt: now,
    };

    const mockPrisma = {
      photo: {
        findFirst: async () => ({ id: 'photo_1', albumId: 'alb_1' }),
      },
      selectionSession: {
        findFirst: async () => null,
        create: async () => createdSession,
      },
      selection: {
        upsert: async () => createdSelection,
      },
    } as unknown as PrismaService;

    const service = new SelectionService(
      mockPrisma,
      mockGallery,
      mockWorkspaces,
    );
    const result = await service.selectPhoto('alb_1', 'photo_1', undefined);

    assert.equal(result.sessionId, 'sess_new');
    assert.equal(result.selection.photoId, 'photo_1');
    assert.equal(result.selection.status, 'SELECTED');
  });

  it('selectPhoto returns existing session for same sessionId', async () => {
    const now = new Date();
    const existingSession = {
      id: 'sess_existing',
      albumId: 'alb_1',
      status: 'DRAFT',
      clientName: null,
      clientEmail: null,
      submittedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const existingSelection = {
      id: 'sel_2',
      sessionId: 'sess_existing',
      photoId: 'photo_2',
      status: 'SELECTED',
      createdAt: now,
      updatedAt: now,
    };

    const mockPrisma = {
      photo: {
        findFirst: async () => ({ id: 'photo_2', albumId: 'alb_1' }),
      },
      selectionSession: {
        findFirst: async () => existingSession,
      },
      selection: {
        upsert: async () => existingSelection,
      },
    } as unknown as PrismaService;

    const service = new SelectionService(
      mockPrisma,
      mockGallery,
      mockWorkspaces,
    );
    const result = await service.selectPhoto(
      'alb_1',
      'photo_2',
      'sess_existing',
    );

    assert.equal(result.sessionId, 'sess_existing');
    assert.equal(result.selection.sessionId, 'sess_existing');
  });

  it('unselectPhoto removes selection', async () => {
    const now = new Date();
    const mockSession = {
      id: 'sess_1',
      albumId: 'alb_1',
      status: 'DRAFT',
      createdAt: now,
      updatedAt: now,
    };
    let deletedCount = 0;

    const mockPrisma = {
      selectionSession: {
        findFirst: async () => mockSession,
      },
      selection: {
        deleteMany: async () => {
          deletedCount++;
          return { count: 1 };
        },
      },
    } as unknown as PrismaService;

    const service = new SelectionService(
      mockPrisma,
      mockGallery,
      mockWorkspaces,
    );
    await service.unselectPhoto('alb_1', 'photo_1', 'sess_1');
    assert.equal(deletedCount, 1);
  });

  it('submitSession sets status to SUBMITTED', async () => {
    const now = new Date();
    const mockSession = {
      id: 'sess_1',
      albumId: 'alb_1',
      status: 'DRAFT',
      clientName: null,
      clientEmail: null,
      submittedAt: null,
      createdAt: now,
      updatedAt: now,
      selections: [],
    };
    const updatedSession = {
      ...mockSession,
      status: 'SUBMITTED',
      submittedAt: now,
      clientName: 'Alice',
      clientEmail: 'alice@example.com',
      selections: [],
    };

    const mockPrisma = {
      selectionSession: {
        findFirst: async () => ({ ...mockSession, selections: [] }),
        update: async () => updatedSession,
      },
    } as unknown as PrismaService;

    const service = new SelectionService(
      mockPrisma,
      mockGallery,
      mockWorkspaces,
    );
    const result = await service.submitSession(
      'alb_1',
      'sess_1',
      'Alice',
      'alice@example.com',
    );

    assert.equal(result.status, 'SUBMITTED');
    assert.ok(result.submittedAt);
  });

  it('submitSession throws when already submitted', async () => {
    const now = new Date();
    const mockSession = {
      id: 'sess_1',
      albumId: 'alb_1',
      status: 'SUBMITTED',
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
      selections: [],
    };

    const mockPrisma = {
      selectionSession: {
        findFirst: async () => mockSession,
      },
    } as unknown as PrismaService;

    const service = new SelectionService(
      mockPrisma,
      mockGallery,
      mockWorkspaces,
    );
    await assert.rejects(
      () => service.submitSession('alb_1', 'sess_1'),
      ConflictException,
    );
  });

  it('exportSelections returns CSV format correctly', async () => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    const mockAlbum = {
      workspaceId: 'ws_1',
      name: 'Test Album',
    };
    const mockSessions = [
      {
        id: 'sess_1',
        albumId: 'alb_1',
        clientName: 'Alice',
        clientEmail: 'alice@example.com',
        status: 'SUBMITTED',
        submittedAt: now,
        createdAt: now,
        updatedAt: now,
        selections: [
          {
            photoId: 'photo_1',
            photo: {
              filename: 'photo1.jpg',
            },
          },
        ],
      },
    ];

    const mockPrisma = {
      album: {
        findUnique: async () => mockAlbum,
      },
      selectionSession: {
        findMany: async () => mockSessions,
      },
    } as unknown as PrismaService;

    const service = new SelectionService(
      mockPrisma,
      mockGallery,
      mockWorkspaces,
    );
    const result = await service.exportSelections('alb_1', 'csv', 'user_1');

    assert.equal(result.contentType, 'text/csv');
    assert.ok(result.data.includes('filename'));
    assert.ok(result.data.includes('photo1.jpg'));
    assert.ok(result.data.includes('alice@example.com'));
  });
});

describe('CommentService', () => {
  it('addComment creates comment with client author type', async () => {
    const now = new Date();
    const mockComment = {
      id: 'cmt_1',
      albumId: 'alb_1',
      photoId: 'photo_1',
      sessionId: 'sess_1',
      authorType: 'client',
      authorId: null,
      content: 'Great shot!',
      createdAt: now,
      updatedAt: now,
    };

    const mockPrisma = {
      comment: {
        create: async () => mockComment,
      },
    } as unknown as PrismaService;

    const service = new CommentService(mockPrisma);
    const result = await service.addComment(
      'alb_1',
      'photo_1',
      'Great shot!',
      'sess_1',
    );

    assert.equal(result.authorType, 'client');
    assert.equal(result.content, 'Great shot!');
    assert.equal(result.photoId, 'photo_1');
  });

  it('getPhotoComments returns comments for photo', async () => {
    const now = new Date();
    const mockComments = [
      {
        id: 'cmt_1',
        albumId: 'alb_1',
        photoId: 'photo_1',
        sessionId: null,
        authorType: 'client',
        authorId: null,
        content: 'Nice!',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cmt_2',
        albumId: 'alb_1',
        photoId: 'photo_1',
        sessionId: 'sess_1',
        authorType: 'client',
        authorId: null,
        content: 'Love it!',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const mockPrisma = {
      comment: {
        findMany: async () => mockComments,
      },
    } as unknown as PrismaService;

    const service = new CommentService(mockPrisma);
    const result = await service.getPhotoComments('alb_1', 'photo_1');

    assert.equal(result.length, 2);
    assert.equal(result[0].content, 'Nice!');
    assert.equal(result[1].sessionId, 'sess_1');
  });
});
