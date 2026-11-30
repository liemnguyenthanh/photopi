import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as bcrypt from 'bcryptjs';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { AppConfig } from '@photopi/config';
import { hashPublicToken } from '@photopi/shared';
import { AlbumsService } from './albums/albums.service';
import { ImportQueueService } from './albums/import-queue.service';
import { GalleryService } from './gallery/gallery.service';
import { ImageDeliveryService } from './image-delivery/image-delivery.service';
import { PrismaService } from './prisma/prisma.service';
import { WorkspacesService } from './workspaces/workspaces.service';

const testConfig: AppConfig = {
  databaseUrl: 'postgresql://localhost/test',
  redisHost: 'localhost',
  redisPort: 6379,
  jwtSecret: 'release3-test-jwt-secret',
  jwtExpiresIn: '1h',
  apiPort: 3001,
  storageMode: 'mock',
  imageCacheDir: path.join(os.tmpdir(), 'photopi-release3-cache'),
};

describe('Release 3: AlbumsService.updateAlbum', () => {
  it('sets and clears passwordHash and expiresAt', async () => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    const storedAlbum = {
      id: 'alb_1',
      workspaceId: 'ws_1',
      name: 'Wedding',
      slug: 'wedding-abc',
      status: 'READY',
      totalPhotos: 10,
      isPublic: true,
      passwordHash: null as string | null,
      expiresAt: null as Date | null,
      publicTokenHash: null,
      sourceProvider: 'google_drive',
      sourceFolderId: 'folder_1',
      idempotencyKey: null,
      createdBy: 'user_1',
      createdAt: now,
      updatedAt: now,
    };

    const mockPrisma = {
      album: {
        findUnique: async () => ({ ...storedAlbum }),
        update: async (args: {
          data: {
            name?: string;
            isPublic?: boolean;
            passwordHash?: string | null;
            expiresAt?: Date | null;
          };
        }) => {
          if (args.data.name !== undefined) storedAlbum.name = args.data.name;
          if (args.data.isPublic !== undefined)
            storedAlbum.isPublic = args.data.isPublic;
          if (args.data.passwordHash !== undefined)
            storedAlbum.passwordHash = args.data.passwordHash;
          if (args.data.expiresAt !== undefined)
            storedAlbum.expiresAt = args.data.expiresAt;
          return { ...storedAlbum, importJobs: [] };
        },
      },
    } as unknown as PrismaService;

    const mockWorkspaces = {
      assertMembership: async () => undefined,
    } as unknown as WorkspacesService;

    const mockQueue = {} as unknown as ImportQueueService;
    const service = new AlbumsService(mockPrisma, mockWorkspaces, mockQueue);

    const expiresAtIso = '2027-06-15T12:00:00.000Z';
    const updated = await service.updateAlbum('user_1', 'alb_1', {
      password: 'secret-password',
      expiresAt: expiresAtIso,
    });

    assert.equal(updated.hasPassword, true);
    assert.equal(updated.expiresAt, expiresAtIso);
    assert.ok(storedAlbum.passwordHash);
    assert.equal(
      await bcrypt.compare('secret-password', storedAlbum.passwordHash),
      true,
    );

    const cleared = await service.updateAlbum('user_1', 'alb_1', {
      password: null,
      expiresAt: null,
    });

    assert.equal(cleared.hasPassword, false);
    assert.equal(cleared.expiresAt, null);
    assert.equal(storedAlbum.passwordHash, null);
    assert.equal(storedAlbum.expiresAt, null);
  });
});

describe('Release 3: GalleryService password, expiration, and branding', () => {
  it('rejects expired albums with ForbiddenException', async () => {
    const token = 'expired-token';
    const mockPrisma = {
      album: {
        findUnique: async () => ({
          id: 'alb_exp',
          workspaceId: 'ws_1',
          name: 'Expired Album',
          slug: 'expired-album',
          status: 'READY',
          totalPhotos: 3,
          isPublic: true,
          passwordHash: null,
          expiresAt: new Date(Date.now() - 60_000),
          publicTokenHash: hashPublicToken(token),
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    } as unknown as PrismaService;

    const galleryService = new GalleryService(mockPrisma, testConfig);
    await assert.rejects(
      () => galleryService.getPublicAlbum(token),
      (err: unknown) =>
        err instanceof ForbiddenException &&
        err.message === 'This share link has expired',
    );
  });

  it('requires password, rejects wrong password with 401, and unlocks with right password', async () => {
    const token = 'protected-token';
    const passwordHash = await bcrypt.hash('gallery-pass', 10);
    const futureExpiry = new Date('2028-01-01T00:00:00.000Z');
    const now = new Date('2026-01-01T00:00:00.000Z');

    const mockAlbum = {
      id: 'alb_prot',
      workspaceId: 'ws_1',
      name: 'Protected Shoot',
      slug: 'protected-shoot',
      status: 'READY',
      totalPhotos: 1,
      isPublic: true,
      passwordHash,
      expiresAt: futureExpiry,
      publicTokenHash: hashPublicToken(token),
      createdAt: now,
      updatedAt: now,
      workspace: {
        brandName: 'Studio Lumiere',
        brandLogoUrl: 'https://example.com/logo.png',
        brandPrimaryColor: '#112233',
      },
    };

    const mockPrisma = {
      album: {
        findUnique: async () => mockAlbum,
      },
      photo: {
        findMany: async () => [
          {
            id: 'photo_1',
            albumId: 'alb_prot',
            filename: 'img1.jpg',
            mimeType: 'image/jpeg',
            fileSize: 1024,
            width: 800,
            height: 600,
            createdAt: now,
          },
        ],
      },
    } as unknown as PrismaService;

    const galleryService = new GalleryService(mockPrisma, testConfig);

    // 1. Without unlock token -> 403 with ALBUM_PASSWORD_REQUIRED
    await assert.rejects(
      () => galleryService.getPublicAlbum(token),
      (err: unknown) => {
        if (!(err instanceof ForbiddenException)) return false;
        const response = err.getResponse() as {
          details?: {
            code?: string;
            albumName?: string;
            branding?: { brandName?: string | null };
          };
        };
        return (
          response.details?.code === 'ALBUM_PASSWORD_REQUIRED' &&
          response.details?.albumName === 'Protected Shoot' &&
          response.details?.branding?.brandName === 'Studio Lumiere'
        );
      },
    );

    // 2. Wrong password -> 401
    await assert.rejects(
      () => galleryService.unlockPublicAlbum(token, 'wrong-pass'),
      UnauthorizedException,
    );

    // 3. Correct password -> returns unlockToken
    const unlocked = await galleryService.unlockPublicAlbum(
      token,
      'gallery-pass',
    );
    assert.ok(unlocked.unlockToken);
    assert.equal(unlocked.expiresIn, 86400);

    // 4. getPublicAlbum with valid unlockToken -> succeeds with metadata & branding
    const summary = await galleryService.getPublicAlbum(
      token,
      unlocked.unlockToken,
    );
    assert.equal(summary.id, 'alb_prot');
    assert.equal(summary.hasPassword, true);
    assert.equal(summary.expiresAt, futureExpiry.toISOString());
    assert.deepEqual(summary.branding, {
      brandName: 'Studio Lumiere',
      brandLogoUrl: 'https://example.com/logo.png',
      brandPrimaryColor: '#112233',
    });

    // 5. listPublicPhotos with valid unlockToken -> appends unlockToken to image URLs
    const photos = await galleryService.listPublicPhotos(
      token,
      undefined,
      undefined,
      unlocked.unlockToken,
    );
    assert.equal(photos.items.length, 1);
    const encodedUnlock = encodeURIComponent(unlocked.unlockToken);
    assert.ok(
      photos.items[0].urls.thumbnail.includes(`&unlockToken=${encodedUnlock}`),
    );
  });
});

describe('Release 3: ImageDeliveryService password protection', () => {
  it('rejects password-protected photo without unlockToken and allows with valid unlockToken', async () => {
    const cacheDir = await fs.mkdtemp(
      path.join(os.tmpdir(), 'photopi-r3-img-'),
    );
    const token = 'public-img-token';
    const passwordHash = await bcrypt.hash('img-pass', 10);

    const mockPrisma = {
      album: {
        findUnique: async () => ({
          id: 'alb_img',
          workspaceId: 'ws_1',
          name: 'Protected Images',
          slug: 'protected-images',
          status: 'READY',
          totalPhotos: 1,
          isPublic: true,
          passwordHash,
          expiresAt: null,
          publicTokenHash: hashPublicToken(token),
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
      photo: {
        findUnique: async () => ({
          id: 'photo_r3',
          albumId: 'alb_img',
          sourceFileId: 'mock_file_r3',
          mimeType: 'image/jpeg',
          album: {
            id: 'alb_img',
            workspaceId: 'ws_1',
            isPublic: true,
            publicTokenHash: hashPublicToken(token),
            passwordHash,
            expiresAt: null,
          },
        }),
      },
    } as unknown as PrismaService;

    const mockWorkspaces = {
      assertMembership: async () => undefined,
    } as unknown as WorkspacesService;

    const galleryService = new GalleryService(mockPrisma, testConfig);
    const imageService = new ImageDeliveryService(mockPrisma, mockWorkspaces, {
      ...testConfig,
      imageCacheDir: cacheDir,
    });

    try {
      await assert.rejects(
        () =>
          imageService.getImage({
            photoId: 'photo_r3',
            variant: 'thumbnail',
            publicToken: token,
          }),
        ForbiddenException,
      );

      const { unlockToken } = await galleryService.unlockPublicAlbum(
        token,
        'img-pass',
      );

      const delivered = await imageService.getImage({
        photoId: 'photo_r3',
        variant: 'thumbnail',
        publicToken: token,
        unlockToken,
      });

      assert.equal(delivered.contentType, 'image/webp');
      assert.ok(delivered.buffer.length > 0);
    } finally {
      await fs.rm(cacheDir, { recursive: true, force: true });
    }
  });
});
