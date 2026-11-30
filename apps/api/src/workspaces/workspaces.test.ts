import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspacesService } from './workspaces.service';

describe('WorkspacesService', () => {
  describe('updateBranding', () => {
    it('throws ForbiddenException when user is not a member', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => null,
        },
      } as unknown as PrismaService;

      const service = new WorkspacesService(prisma);

      await assert.rejects(
        () =>
          service.updateBranding('user_1', 'ws_1', {
            brandName: 'Studio Lumina',
          }),
        ForbiddenException,
      );
    });

    it('trims branding fields, converts empty strings to null, and returns WorkspaceDto', async () => {
      const now = new Date('2026-11-28T00:00:00.000Z');
      let capturedUpdate: Record<string, unknown> | null = null;

      const prisma = {
        workspaceMember: {
          findUnique: async () => ({
            id: 'mem_1',
            workspaceId: 'ws_1',
            userId: 'user_1',
            role: 'OWNER',
            createdAt: now,
          }),
        },
        workspace: {
          update: async ({
            where,
            data,
          }: {
            where: { id: string };
            data: Record<string, unknown>;
          }) => {
            capturedUpdate = { where, data };
            return {
              id: where.id,
              name: 'My Studio',
              slug: 'my-studio-abc123',
              ownerId: 'user_1',
              status: 'ACTIVE',
              brandName: data.brandName ?? null,
              brandLogoUrl: data.brandLogoUrl ?? null,
              brandPrimaryColor: data.brandPrimaryColor ?? null,
              createdAt: now,
              updatedAt: now,
            };
          },
        },
      } as unknown as PrismaService;

      const service = new WorkspacesService(prisma);
      const result = await service.updateBranding('user_1', 'ws_1', {
        brandName: '  Studio Lumina  ',
        brandLogoUrl: '   ',
        brandPrimaryColor: '#f59e0b',
      });

      assert.deepEqual(capturedUpdate, {
        where: { id: 'ws_1' },
        data: {
          brandName: 'Studio Lumina',
          brandLogoUrl: null,
          brandPrimaryColor: '#f59e0b',
        },
      });
      assert.deepEqual(result, {
        id: 'ws_1',
        name: 'My Studio',
        slug: 'my-studio-abc123',
        role: 'OWNER',
        branding: {
          brandName: 'Studio Lumina',
          brandLogoUrl: null,
          brandPrimaryColor: '#f59e0b',
        },
        createdAt: now.toISOString(),
      });
    });

    it('clears branding fields when null is passed and leaves undefined fields untouched', async () => {
      const now = new Date('2026-11-28T00:00:00.000Z');
      let capturedData: Record<string, unknown> = {};

      const prisma = {
        workspaceMember: {
          findUnique: async () => ({
            id: 'mem_1',
            workspaceId: 'ws_1',
            userId: 'user_1',
            role: 'MEMBER',
            createdAt: now,
          }),
        },
        workspace: {
          update: async ({
            where,
            data,
          }: {
            where: { id: string };
            data: Record<string, unknown>;
          }) => {
            capturedData = data;
            return {
              id: where.id,
              name: 'My Studio',
              slug: 'my-studio-abc123',
              ownerId: 'user_1',
              status: 'ACTIVE',
              brandName: null,
              brandLogoUrl: 'https://cdn.example.com/logo.png',
              brandPrimaryColor: null,
              createdAt: now,
              updatedAt: now,
            };
          },
        },
      } as unknown as PrismaService;

      const service = new WorkspacesService(prisma);
      const result = await service.updateBranding('user_1', 'ws_1', {
        brandName: null,
      });

      assert.equal(capturedData.brandName, null);
      assert.equal(capturedData.brandLogoUrl, undefined);
      assert.equal(capturedData.brandPrimaryColor, undefined);
      assert.equal(result.role, 'MEMBER');
      assert.deepEqual(result.branding, {
        brandName: null,
        brandLogoUrl: 'https://cdn.example.com/logo.png',
        brandPrimaryColor: null,
      });
    });
  });

  describe('getWorkspaceStats', () => {
    it('throws ForbiddenException when user is not a member', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => null,
        },
      } as unknown as PrismaService;

      const service = new WorkspacesService(prisma);

      await assert.rejects(
        () => service.getWorkspaceStats('user_1', 'ws_1'),
        ForbiddenException,
      );
    });

    it('computes and returns WorkspaceStatsDto for workspace member', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({
            id: 'mem_1',
            workspaceId: 'ws_1',
            userId: 'user_1',
            role: 'OWNER',
          }),
        },
        album: {
          count: async ({ where }: { where: Record<string, unknown> }) => {
            if (where.status === 'READY') return 6;
            if (where.status === 'IMPORTING') return 2;
            if (where.status === 'FAILED') return 1;
            if (where.isPublic === true) return 5;
            if (where.expiresAt) return 2;
            if (where.passwordHash) return 3;
            return 9;
          },
          aggregate: async () => ({
            _sum: { totalPhotos: 240 },
          }),
        },
        selectionSession: {
          count: async ({ where }: { where: Record<string, unknown> }) =>
            where.status === 'SUBMITTED' ? 4 : 7,
        },
        selection: {
          count: async ({ where }: { where: Record<string, unknown> }) => {
            assert.equal(where.status, 'SELECTED');
            return 85;
          },
        },
        comment: {
          count: async () => 19,
        },
      } as unknown as PrismaService;

      const service = new WorkspacesService(prisma);
      const stats = await service.getWorkspaceStats('user_1', 'ws_1');

      assert.deepEqual(stats, {
        totalAlbums: 9,
        readyAlbums: 6,
        importingAlbums: 2,
        failedAlbums: 1,
        publicAlbums: 5,
        expiredAlbums: 2,
        protectedAlbums: 3,
        totalPhotos: 240,
        totalSelectionSessions: 7,
        submittedSessions: 4,
        totalSelectedPhotos: 85,
        totalComments: 19,
      });
    });

    it('returns 0 for totalPhotos when workspace has no albums', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({
            id: 'mem_1',
            workspaceId: 'ws_1',
            userId: 'user_1',
            role: 'OWNER',
          }),
        },
        album: {
          count: async () => 0,
          aggregate: async () => ({
            _sum: { totalPhotos: null },
          }),
        },
        selectionSession: {
          count: async () => 0,
        },
        selection: {
          count: async () => 0,
        },
        comment: {
          count: async () => 0,
        },
      } as unknown as PrismaService;

      const service = new WorkspacesService(prisma);
      const stats = await service.getWorkspaceStats('user_1', 'ws_1');

      assert.equal(stats.totalPhotos, 0);
      assert.equal(stats.totalAlbums, 0);
    });
  });
});
