import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  const now = new Date('2026-11-28T10:00:00.000Z');

  describe('listNotifications', () => {
    it('returns mapped notifications and unreadCount with workspaceId and unreadOnly filters', async () => {
      let capturedFindMany: Record<string, unknown> | null = null;
      let capturedCount: Record<string, unknown> | null = null;

      const prisma = {
        notification: {
          findMany: async (args: Record<string, unknown>) => {
            capturedFindMany = args;
            return [
              {
                id: 'notif_1',
                workspaceId: 'ws_1',
                userId: 'user_1',
                type: 'SELECTION_SUBMITTED',
                title: 'Selection submitted',
                message: 'Client submitted 12 photos',
                link: '/albums/alb_1',
                isRead: false,
                readAt: null,
                metadata: { albumId: 'alb_1' },
                createdAt: now,
              },
            ];
          },
          count: async (args: Record<string, unknown>) => {
            capturedCount = args;
            return 3;
          },
        },
      } as unknown as PrismaService;

      const service = new NotificationsService(prisma);
      const result = await service.listNotifications('user_1', {
        workspaceId: 'ws_1',
        unreadOnly: true,
      });

      assert.deepEqual(capturedFindMany, {
        where: {
          userId: 'user_1',
          workspaceId: 'ws_1',
          isRead: false,
        },
        orderBy: { createdAt: 'desc' },
      });
      assert.deepEqual(capturedCount, {
        where: {
          userId: 'user_1',
          workspaceId: 'ws_1',
          isRead: false,
        },
      });
      assert.deepEqual(result, {
        items: [
          {
            id: 'notif_1',
            workspaceId: 'ws_1',
            userId: 'user_1',
            type: 'SELECTION_SUBMITTED',
            title: 'Selection submitted',
            message: 'Client submitted 12 photos',
            link: '/albums/alb_1',
            isRead: false,
            readAt: null,
            metadata: { albumId: 'alb_1' },
            createdAt: now.toISOString(),
          },
        ],
        unreadCount: 3,
      });
    });

    it('lists all notifications for user when no options are passed', async () => {
      let capturedFindMany: Record<string, unknown> | null = null;

      const prisma = {
        notification: {
          findMany: async (args: Record<string, unknown>) => {
            capturedFindMany = args;
            return [];
          },
          count: async () => 0,
        },
      } as unknown as PrismaService;

      const service = new NotificationsService(prisma);
      const result = await service.listNotifications('user_1');

      assert.deepEqual(capturedFindMany, {
        where: { userId: 'user_1' },
        orderBy: { createdAt: 'desc' },
      });
      assert.deepEqual(result, { items: [], unreadCount: 0 });
    });
  });

  describe('markAsRead', () => {
    it('throws NotFoundException when notification does not exist', async () => {
      const prisma = {
        notification: {
          findUnique: async () => null,
        },
      } as unknown as PrismaService;

      const service = new NotificationsService(prisma);

      await assert.rejects(
        () => service.markAsRead('user_1', 'notif_missing'),
        NotFoundException,
      );
    });

    it('throws NotFoundException when notification belongs to another user', async () => {
      const prisma = {
        notification: {
          findUnique: async () => ({
            id: 'notif_1',
            workspaceId: 'ws_1',
            userId: 'user_other',
            type: 'COMMENT_ADDED',
            title: 'New comment',
            message: 'Looks great',
            link: null,
            isRead: false,
            readAt: null,
            metadata: null,
            createdAt: now,
          }),
        },
      } as unknown as PrismaService;

      const service = new NotificationsService(prisma);

      await assert.rejects(
        () => service.markAsRead('user_1', 'notif_1'),
        NotFoundException,
      );
    });

    it('marks unread notification as read and returns NotificationDto', async () => {
      let capturedUpdate: Record<string, unknown> | null = null;

      const prisma = {
        notification: {
          findUnique: async () => ({
            id: 'notif_1',
            workspaceId: 'ws_1',
            userId: 'user_1',
            type: 'COMMENT_ADDED',
            title: 'New comment',
            message: 'Looks great',
            link: null,
            isRead: false,
            readAt: null,
            metadata: null,
            createdAt: now,
          }),
          update: async (args: {
            where: { id: string };
            data: { isRead: boolean; readAt: Date };
          }) => {
            capturedUpdate = args;
            return {
              id: args.where.id,
              workspaceId: 'ws_1',
              userId: 'user_1',
              type: 'COMMENT_ADDED',
              title: 'New comment',
              message: 'Looks great',
              link: null,
              isRead: args.data.isRead,
              readAt: args.data.readAt,
              metadata: null,
              createdAt: now,
            };
          },
        },
      } as unknown as PrismaService;

      const service = new NotificationsService(prisma);
      const result = await service.markAsRead('user_1', 'notif_1');

      assert.ok(capturedUpdate);
      assert.equal(result.isRead, true);
      assert.ok(result.readAt !== null);
      assert.equal(result.id, 'notif_1');
    });
  });

  describe('markAllAsRead', () => {
    it('updates unread notifications scoped by userId and optional workspaceId', async () => {
      let capturedUpdateMany: Record<string, unknown> | null = null;

      const prisma = {
        notification: {
          updateMany: async (args: Record<string, unknown>) => {
            capturedUpdateMany = args;
            return { count: 5 };
          },
        },
      } as unknown as PrismaService;

      const service = new NotificationsService(prisma);
      const result = await service.markAllAsRead('user_1', 'ws_1');

      assert.ok(capturedUpdateMany);
      assert.deepEqual(
        (capturedUpdateMany as { where: Record<string, unknown> }).where,
        {
          userId: 'user_1',
          isRead: false,
          workspaceId: 'ws_1',
        },
      );
      assert.deepEqual(result, { updatedCount: 5 });
    });
  });

  describe('deleteNotification', () => {
    it('throws NotFoundException when notification is missing or owned by another user', async () => {
      const prisma = {
        notification: {
          findUnique: async () => ({
            id: 'notif_1',
            workspaceId: 'ws_1',
            userId: 'user_2',
            type: 'INFO',
            title: 'Title',
            message: 'Message',
            link: null,
            isRead: false,
            readAt: null,
            metadata: null,
            createdAt: now,
          }),
        },
      } as unknown as PrismaService;

      const service = new NotificationsService(prisma);

      await assert.rejects(
        () => service.deleteNotification('user_1', 'notif_1'),
        NotFoundException,
      );
    });

    it('deletes owned notification and returns { deleted: true }', async () => {
      let deletedId: string | null = null;

      const prisma = {
        notification: {
          findUnique: async () => ({
            id: 'notif_1',
            workspaceId: 'ws_1',
            userId: 'user_1',
            type: 'INFO',
            title: 'Title',
            message: 'Message',
            link: null,
            isRead: false,
            readAt: null,
            metadata: null,
            createdAt: now,
          }),
          delete: async ({ where }: { where: { id: string } }) => {
            deletedId = where.id;
            return { id: where.id };
          },
        },
      } as unknown as PrismaService;

      const service = new NotificationsService(prisma);
      const result = await service.deleteNotification('user_1', 'notif_1');

      assert.equal(deletedId, 'notif_1');
      assert.deepEqual(result, { deleted: true });
    });
  });

  describe('createNotification', () => {
    it('creates a notification and returns NotificationDto', async () => {
      let capturedData: Record<string, unknown> | null = null;

      const prisma = {
        notification: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            capturedData = data;
            return {
              id: 'notif_new',
              workspaceId: data.workspaceId,
              userId: data.userId,
              type: data.type,
              title: data.title,
              message: data.message,
              link: data.link ?? null,
              isRead: false,
              readAt: null,
              metadata: data.metadata ?? null,
              createdAt: now,
            };
          },
        },
      } as unknown as PrismaService;

      const service = new NotificationsService(prisma);
      const result = await service.createNotification({
        workspaceId: 'ws_1',
        userId: 'user_1',
        type: 'ALBUM_APPROVED',
        title: 'Album approved',
        message: 'Your album was approved',
        link: '/albums/alb_1',
        metadata: { albumId: 'alb_1' },
      });

      assert.deepEqual(capturedData, {
        workspaceId: 'ws_1',
        userId: 'user_1',
        type: 'ALBUM_APPROVED',
        title: 'Album approved',
        message: 'Your album was approved',
        link: '/albums/alb_1',
        metadata: { albumId: 'alb_1' },
      });
      assert.deepEqual(result, {
        id: 'notif_new',
        workspaceId: 'ws_1',
        userId: 'user_1',
        type: 'ALBUM_APPROVED',
        title: 'Album approved',
        message: 'Your album was approved',
        link: '/albums/alb_1',
        isRead: false,
        readAt: null,
        metadata: { albumId: 'alb_1' },
        createdAt: now.toISOString(),
      });
    });
  });
});
