import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ApprovalService } from './approval.service';

describe('ApprovalService', () => {
  const now = new Date('2026-11-28T00:00:00.000Z');

  function makeAlbum(overrides: Record<string, unknown> = {}) {
    return {
      id: 'alb_1',
      workspaceId: 'ws_1',
      name: 'Wedding Shoot',
      approvalStatus: 'PENDING',
      currentRevision: 1,
      createdBy: 'owner_1',
      createdAt: now,
      updatedAt: now,
      ...overrides,
    };
  }

  describe('access checks', () => {
    it('throws NotFoundException when album does not exist', async () => {
      const prisma = {
        album: { findUnique: async () => null },
      } as unknown as PrismaService;

      const service = new ApprovalService(prisma);
      await assert.rejects(
        () => service.getOverview('user_1', 'missing_alb'),
        NotFoundException,
      );
    });

    it('throws ForbiddenException when user is not a workspace member', async () => {
      const prisma = {
        album: { findUnique: async () => makeAlbum() },
        workspaceMember: { findUnique: async () => null },
      } as unknown as PrismaService;

      const service = new ApprovalService(prisma);
      await assert.rejects(
        () => service.getOverview('user_2', 'alb_1'),
        ForbiddenException,
      );
    });
  });

  describe('addReviewer & removeReviewer', () => {
    it('links existing user, logs history, and creates REVIEW_REQUESTED notification', async () => {
      const historyCalls: Array<Record<string, unknown>> = [];
      const notificationCalls: Array<Record<string, unknown>> = [];

      const prisma = {
        album: { findUnique: async () => makeAlbum() },
        workspaceMember: { findUnique: async () => ({ id: 'mem_1' }) },
        user: {
          findUnique: async ({ where }: { where: { email: string } }) =>
            where.email === 'client@example.com'
              ? {
                  id: 'user_client',
                  email: 'client@example.com',
                  name: 'Client',
                }
              : null,
        },
        albumReviewer: {
          upsert: async ({ create }: { create: Record<string, unknown> }) => ({
            id: 'rev_1',
            albumId: create.albumId,
            userId: create.userId,
            email: create.email,
            name: create.name,
            status: 'PENDING',
            comment: null,
            reviewedAt: null,
            createdAt: now,
          }),
        },
        approvalHistory: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            historyCalls.push(data);
            return { id: 'hist_1', ...data, createdAt: now };
          },
        },
        notification: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            notificationCalls.push(data);
            return { id: 'notif_1', ...data, createdAt: now };
          },
        },
      } as unknown as PrismaService;

      const service = new ApprovalService(prisma);
      const result = await service.addReviewer('owner_1', 'alb_1', {
        email: '  Client@Example.com ',
        name: 'Alice Client',
      });

      assert.equal(result.email, 'client@example.com');
      assert.equal(result.userId, 'user_client');
      assert.equal(result.name, 'Alice Client');
      assert.equal(result.status, 'PENDING');
      assert.equal(historyCalls.length, 1);
      assert.equal(historyCalls[0].action, 'REVIEWER_ADDED');
      assert.equal(notificationCalls.length, 1);
      assert.equal(notificationCalls[0].type, 'REVIEW_REQUESTED');
      assert.equal(notificationCalls[0].userId, 'user_client');
    });

    it('removes a reviewer belonging to the album', async () => {
      let deletedId: string | null = null;
      const prisma = {
        album: { findUnique: async () => makeAlbum() },
        workspaceMember: { findUnique: async () => ({ id: 'mem_1' }) },
        albumReviewer: {
          findUnique: async () => ({ id: 'rev_1', albumId: 'alb_1' }),
          delete: async ({ where }: { where: { id: string } }) => {
            deletedId = where.id;
            return { id: where.id };
          },
        },
      } as unknown as PrismaService;

      const service = new ApprovalService(prisma);
      const result = await service.removeReviewer('owner_1', 'alb_1', 'rev_1');

      assert.deepEqual(result, { removed: true });
      assert.equal(deletedId, 'rev_1');
    });
  });

  describe('submitForReview & submitDecision', () => {
    it('sets album to IN_REVIEW and notifies linked reviewers', async () => {
      let updatedStatus: unknown = null;
      const notifications: Array<Record<string, unknown>> = [];

      const prisma = {
        album: {
          findUnique: async () =>
            makeAlbum({
              approvalStatus: (updatedStatus as string) ?? 'PENDING',
            }),
          update: async ({ data }: { data: { approvalStatus: string } }) => {
            updatedStatus = data.approvalStatus;
            return makeAlbum({ approvalStatus: updatedStatus });
          },
        },
        workspaceMember: { findUnique: async () => ({ id: 'mem_1' }) },
        approvalHistory: {
          create: async () => ({ id: 'hist_1', createdAt: now }),
          findMany: async () => [],
        },
        albumReviewer: {
          findMany: async () => [
            {
              id: 'rev_1',
              albumId: 'alb_1',
              userId: 'user_r1',
              email: 'r1@example.com',
              name: 'R1',
              status: 'PENDING',
              comment: null,
              reviewedAt: null,
              createdAt: now,
            },
            {
              id: 'rev_2',
              albumId: 'alb_1',
              userId: null,
              email: 'ext@example.com',
              name: 'External',
              status: 'PENDING',
              comment: null,
              reviewedAt: null,
              createdAt: now,
            },
          ],
        },
        albumRevision: { findMany: async () => [] },
        notification: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            notifications.push(data);
            return { id: 'notif', ...data, createdAt: now };
          },
        },
      } as unknown as PrismaService;

      const service = new ApprovalService(prisma);
      const overview = await service.submitForReview('owner_1', 'alb_1');

      assert.equal(updatedStatus, 'IN_REVIEW');
      assert.equal(overview.approvalStatus, 'IN_REVIEW');
      assert.equal(notifications.length, 1);
      assert.equal(notifications[0].userId, 'user_r1');
    });

    it('marks album APPROVED when all reviewers approve, and CHANGES_REQUESTED when changes are requested', async () => {
      const reviewerState = [
        {
          id: 'rev_1',
          albumId: 'alb_1',
          userId: 'u_1',
          email: 'u1@example.com',
          name: 'U1',
          status: 'APPROVED',
          comment: null as string | null,
          reviewedAt: now as Date | null,
          createdAt: now,
        },
        {
          id: 'rev_2',
          albumId: 'alb_1',
          userId: 'u_2',
          email: 'u2@example.com',
          name: 'U2',
          status: 'PENDING',
          comment: null as string | null,
          reviewedAt: null as Date | null,
          createdAt: now,
        },
      ];
      let albumStatus = 'IN_REVIEW';

      const prisma = {
        album: {
          findUnique: async () => makeAlbum({ approvalStatus: albumStatus }),
          update: async ({ data }: { data: { approvalStatus: string } }) => {
            albumStatus = data.approvalStatus;
            return makeAlbum({ approvalStatus: albumStatus });
          },
        },
        workspaceMember: { findUnique: async () => ({ id: 'mem_1' }) },
        albumReviewer: {
          findMany: async () => reviewerState,
          update: async ({
            where,
            data,
          }: {
            where: { id: string };
            data: {
              userId?: string;
              status: string;
              comment: string | null;
              reviewedAt: Date;
            };
          }) => {
            const target = reviewerState.find((r) => r.id === where.id)!;
            target.status = data.status;
            target.comment = data.comment;
            target.reviewedAt = data.reviewedAt;
            return target;
          },
        },
        albumRevision: { findMany: async () => [] },
        approvalHistory: {
          create: async () => ({ id: 'hist', createdAt: now }),
          findMany: async () => [],
        },
        notification: {
          create: async () => ({ id: 'notif', createdAt: now }),
        },
      } as unknown as PrismaService;

      const service = new ApprovalService(prisma);

      const approvedOverview = await service.submitDecision(
        'u_2',
        'u2@example.com',
        'alb_1',
        { status: 'APPROVED', comment: 'Looks great!' },
      );
      assert.equal(approvedOverview.approvalStatus, 'APPROVED');

      const changesOverview = await service.submitDecision(
        'u_1',
        'u1@example.com',
        'alb_1',
        { status: 'CHANGES_REQUESTED', comment: 'Crop photo 3' },
      );
      assert.equal(changesOverview.approvalStatus, 'CHANGES_REQUESTED');
    });
  });

  describe('createRevision & listRevisions', () => {
    it('increments revision, resets reviewers to PENDING, and notifies linked reviewers', async () => {
      let resetCalled = false;
      let updatedAlbumData: Record<string, unknown> = {};
      const notifications: Array<Record<string, unknown>> = [];

      const prisma = {
        album: {
          findUnique: async () => makeAlbum({ currentRevision: 1 }),
          update: async ({ data }: { data: Record<string, unknown> }) => {
            updatedAlbumData = data;
            return makeAlbum(data);
          },
        },
        workspaceMember: { findUnique: async () => ({ id: 'mem_1' }) },
        albumRevision: {
          create: async ({ data }: { data: Record<string, unknown> }) => ({
            id: 'rev_v2',
            ...data,
            createdAt: now,
          }),
          findMany: async () => [
            {
              id: 'rev_v2',
              albumId: 'alb_1',
              revisionNumber: 2,
              title: 'Color graded v2',
              notes: 'Adjusted warmth',
              status: 'IN_REVIEW',
              createdById: 'owner_1',
              createdAt: now,
            },
          ],
        },
        albumReviewer: {
          updateMany: async () => {
            resetCalled = true;
            return { count: 1 };
          },
          findMany: async () => [
            { id: 'r1', userId: 'u_1', email: 'u1@example.com' },
          ],
        },
        approvalHistory: {
          create: async () => ({ id: 'hist_1', createdAt: now }),
        },
        notification: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            notifications.push(data);
            return { id: 'notif_1', ...data, createdAt: now };
          },
        },
      } as unknown as PrismaService;

      const service = new ApprovalService(prisma);
      const created = await service.createRevision('owner_1', 'alb_1', {
        title: 'Color graded v2',
        notes: 'Adjusted warmth',
      });

      assert.equal(created.revisionNumber, 2);
      assert.equal(created.status, 'IN_REVIEW');
      assert.equal(updatedAlbumData.currentRevision, 2);
      assert.equal(updatedAlbumData.approvalStatus, 'IN_REVIEW');
      assert.equal(resetCalled, true);
      assert.equal(notifications.length, 1);
      assert.equal(notifications[0].type, 'REVISION_CREATED');

      const listed = await service.listRevisions('owner_1', 'alb_1');
      assert.equal(listed.length, 1);
      assert.equal(listed[0].revisionNumber, 2);
    });
  });
});
