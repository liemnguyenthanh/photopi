import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MembersService } from './members.service';

describe('MembersService', () => {
  const now = new Date('2026-11-28T00:00:00.000Z');

  describe('listMembers', () => {
    it('throws ForbiddenException when user is not a member', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => null,
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      await assert.rejects(
        () => service.listMembers('user_1', 'ws_1'),
        ForbiddenException,
      );
    });

    it('returns mapped WorkspaceMemberDto list for workspace member', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({
            id: 'mem_1',
            workspaceId: 'ws_1',
            userId: 'user_1',
            role: 'MEMBER',
          }),
          findMany: async () => [
            {
              id: 'mem_1',
              workspaceId: 'ws_1',
              userId: 'user_1',
              role: 'OWNER',
              createdAt: now,
              user: {
                email: 'owner@example.com',
                name: 'Owner',
                avatarUrl: null,
              },
            },
          ],
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      const result = await service.listMembers('user_1', 'ws_1');

      assert.deepEqual(result, [
        {
          id: 'mem_1',
          workspaceId: 'ws_1',
          userId: 'user_1',
          email: 'owner@example.com',
          name: 'Owner',
          avatarUrl: null,
          role: 'OWNER',
          createdAt: now.toISOString(),
        },
      ]);
    });
  });

  describe('inviteMember', () => {
    it('throws ForbiddenException when caller is MEMBER or REVIEWER', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({
            id: 'mem_1',
            workspaceId: 'ws_1',
            userId: 'user_1',
            role: 'MEMBER',
          }),
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      await assert.rejects(
        () =>
          service.inviteMember('user_1', 'ws_1', {
            email: 'new@example.com',
          }),
        ForbiddenException,
      );
    });

    it('throws ConflictException when invited email is already a member', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async ({
            where,
          }: {
            where: {
              workspaceId_userId: { workspaceId: string; userId: string };
            };
          }) => {
            if (where.workspaceId_userId.userId === 'admin_1') {
              return { id: 'mem_admin', role: 'ADMIN' };
            }
            return { id: 'mem_existing', role: 'MEMBER' };
          },
        },
        user: {
          findUnique: async () => ({
            id: 'user_2',
            email: 'existing@example.com',
          }),
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      await assert.rejects(
        () =>
          service.inviteMember('admin_1', 'ws_1', {
            email: 'existing@example.com',
          }),
        ConflictException,
      );
    });

    it('creates invitation with 7-day expiry and creates notification if user exists', async () => {
      let createdInvitationData: Record<string, unknown> = {};
      let createdNotificationData: Record<string, unknown> = {};

      const prisma = {
        workspaceMember: {
          findUnique: async ({
            where,
          }: {
            where: {
              workspaceId_userId: { workspaceId: string; userId: string };
            };
          }) => {
            if (where.workspaceId_userId.userId === 'owner_1') {
              return { id: 'mem_owner', role: 'OWNER' };
            }
            return null;
          },
        },
        user: {
          findUnique: async () => ({
            id: 'user_2',
            email: 'invitee@example.com',
          }),
        },
        workspaceInvitation: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            createdInvitationData = data;
            return {
              id: 'inv_1',
              workspaceId: data.workspaceId,
              email: data.email,
              role: data.role,
              token: data.token,
              status: data.status,
              invitedById: data.invitedById,
              expiresAt: data.expiresAt,
              createdAt: now,
            };
          },
        },
        notification: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            createdNotificationData = data;
            return { id: 'notif_1', ...data };
          },
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      const result = await service.inviteMember('owner_1', 'ws_1', {
        email: '  Invitee@Example.com ',
        role: 'REVIEWER',
      });

      assert.equal(result.email, 'invitee@example.com');
      assert.equal(result.role, 'REVIEWER');
      assert.equal(result.status, 'PENDING');
      assert.equal(typeof createdInvitationData.token, 'string');
      assert.ok((createdInvitationData.token as string).length >= 32);
      assert.ok(createdInvitationData.expiresAt instanceof Date);
      assert.equal(createdNotificationData.userId, 'user_2');
      assert.equal(createdNotificationData.type, 'WORKSPACE_INVITATION');
    });
  });

  describe('acceptInvitation', () => {
    it('throws NotFoundException when token does not exist', async () => {
      const prisma = {
        workspaceInvitation: {
          findUnique: async () => null,
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      await assert.rejects(
        () => service.acceptInvitation('user_2', 'missing-token'),
        NotFoundException,
      );
    });

    it('throws BadRequestException when invitation is expired', async () => {
      const prisma = {
        workspaceInvitation: {
          findUnique: async () => ({
            id: 'inv_1',
            workspaceId: 'ws_1',
            email: 'user2@example.com',
            role: 'MEMBER',
            status: 'PENDING',
            expiresAt: new Date(Date.now() - 1000),
          }),
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      await assert.rejects(
        () => service.acceptInvitation('user_2', 'expired-token'),
        BadRequestException,
      );
    });

    it('throws ForbiddenException when user email does not match invitation email', async () => {
      const prisma = {
        workspaceInvitation: {
          findUnique: async () => ({
            id: 'inv_1',
            workspaceId: 'ws_1',
            email: 'other@example.com',
            role: 'MEMBER',
            status: 'PENDING',
            expiresAt: new Date(Date.now() + 60_000),
          }),
        },
        user: {
          findUnique: async () => ({
            id: 'user_2',
            email: 'user2@example.com',
          }),
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      await assert.rejects(
        () => service.acceptInvitation('user_2', 'valid-token'),
        ForbiddenException,
      );
    });

    it('creates membership and marks invitation ACCEPTED in transaction', async () => {
      let invitationUpdated = false;

      const prisma = {
        workspaceInvitation: {
          findUnique: async () => ({
            id: 'inv_1',
            workspaceId: 'ws_1',
            email: 'user2@example.com',
            role: 'ADMIN',
            status: 'PENDING',
            expiresAt: new Date(Date.now() + 60_000),
          }),
        },
        user: {
          findUnique: async () => ({
            id: 'user_2',
            email: 'user2@example.com',
          }),
        },
        $transaction: async (
          fn: (tx: {
            workspaceMember: {
              findUnique: () => Promise<null>;
              create: (args: {
                data: { workspaceId: string; userId: string; role: string };
              }) => Promise<Record<string, unknown>>;
            };
            workspaceInvitation: {
              update: () => Promise<Record<string, unknown>>;
            };
          }) => Promise<unknown>,
        ) =>
          fn({
            workspaceMember: {
              findUnique: async () => null,
              create: async ({ data }) => ({
                id: 'mem_2',
                workspaceId: data.workspaceId,
                userId: data.userId,
                role: data.role,
                createdAt: now,
                user: {
                  email: 'user2@example.com',
                  name: 'User Two',
                  avatarUrl: null,
                },
              }),
            },
            workspaceInvitation: {
              update: async () => {
                invitationUpdated = true;
                return { id: 'inv_1', status: 'ACCEPTED' };
              },
            },
          }),
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      const member = await service.acceptInvitation('user_2', 'valid-token');

      assert.equal(invitationUpdated, true);
      assert.equal(member.id, 'mem_2');
      assert.equal(member.role, 'ADMIN');
      assert.equal(member.email, 'user2@example.com');
    });
  });

  describe('revokeInvitation', () => {
    it('revokes a pending invitation as admin', async () => {
      let updatedStatus = '';
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({ id: 'mem_1', role: 'ADMIN' }),
        },
        workspaceInvitation: {
          findFirst: async () => ({ id: 'inv_1', status: 'PENDING' }),
          update: async ({ data }: { data: { status: string } }) => {
            updatedStatus = data.status;
            return { id: 'inv_1', status: data.status };
          },
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      const res = await service.revokeInvitation('admin_1', 'ws_1', 'inv_1');

      assert.deepEqual(res, { revoked: true });
      assert.equal(updatedStatus, 'REVOKED');
    });
  });

  describe('updateMemberRole & removeMember', () => {
    it('prevents changing OWNER role', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({ id: 'mem_admin', role: 'ADMIN' }),
          findFirst: async () => ({
            id: 'mem_owner',
            workspaceId: 'ws_1',
            userId: 'owner_1',
            role: 'OWNER',
            createdAt: now,
            user: {
              email: 'owner@example.com',
              name: 'Owner',
              avatarUrl: null,
            },
          }),
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      await assert.rejects(
        () =>
          service.updateMemberRole('admin_1', 'ws_1', 'mem_owner', {
            role: 'MEMBER',
          }),
        ForbiddenException,
      );
    });

    it('updates non-owner member role', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({ id: 'mem_owner', role: 'OWNER' }),
          findFirst: async () => ({
            id: 'mem_2',
            workspaceId: 'ws_1',
            userId: 'user_2',
            role: 'MEMBER',
            createdAt: now,
            user: { email: 'u2@example.com', name: 'U2', avatarUrl: null },
          }),
          update: async ({ data }: { data: { role: string } }) => ({
            id: 'mem_2',
            workspaceId: 'ws_1',
            userId: 'user_2',
            role: data.role,
            createdAt: now,
            user: { email: 'u2@example.com', name: 'U2', avatarUrl: null },
          }),
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      const updated = await service.updateMemberRole(
        'owner_1',
        'ws_1',
        'mem_2',
        {
          role: 'ADMIN',
        },
      );

      assert.equal(updated.role, 'ADMIN');
    });

    it('prevents removing OWNER and removes non-owner member', async () => {
      let deletedId = '';
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({ id: 'mem_admin', role: 'ADMIN' }),
          findFirst: async ({ where }: { where: { id: string } }) => {
            if (where.id === 'mem_owner') {
              return { id: 'mem_owner', role: 'OWNER' };
            }
            return { id: 'mem_2', role: 'MEMBER' };
          },
          delete: async ({ where }: { where: { id: string } }) => {
            deletedId = where.id;
            return { id: where.id };
          },
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);

      await assert.rejects(
        () => service.removeMember('admin_1', 'ws_1', 'mem_owner'),
        ForbiddenException,
      );

      const res = await service.removeMember('admin_1', 'ws_1', 'mem_2');
      assert.deepEqual(res, { removed: true });
      assert.equal(deletedId, 'mem_2');
    });
  });

  describe('custom domain', () => {
    it('normalizes domain, generates photopi-verify token, and sets verified=false', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({ id: 'mem_owner', role: 'OWNER' }),
        },
        workspace: {
          findUnique: async () => null,
          update: async ({
            data,
          }: {
            data: {
              customDomain: string;
              customDomainVerified: boolean;
              customDomainVerificationToken: string;
            };
          }) => data,
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      const res = await service.setCustomDomain('owner_1', 'ws_1', {
        customDomain: '  Gallery.Example.COM  ',
      });

      assert.equal(res.customDomain, 'gallery.example.com');
      assert.equal(res.verified, false);
      assert.ok(res.verificationToken?.startsWith('photopi-verify-'));
      assert.equal(res.dnsRecordName, '_photopi-verify.gallery.example.com');
      assert.equal(res.dnsRecordValue, res.verificationToken);
    });

    it('verifies custom domain and creates DOMAIN_VERIFIED notification', async () => {
      let notifType = '';
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({ id: 'mem_owner', role: 'OWNER' }),
        },
        workspace: {
          findUnique: async () => ({
            customDomain: 'gallery.example.com',
            customDomainVerified: false,
            customDomainVerificationToken: 'photopi-verify-abc',
          }),
          update: async () => ({
            customDomain: 'gallery.example.com',
            customDomainVerified: true,
            customDomainVerificationToken: 'photopi-verify-abc',
          }),
        },
        notification: {
          create: async ({ data }: { data: { type: string } }) => {
            notifType = data.type;
            return { id: 'notif_1', ...data };
          },
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      const res = await service.verifyCustomDomain('owner_1', 'ws_1');

      assert.equal(res.verified, true);
      assert.equal(notifType, 'DOMAIN_VERIFIED');
    });

    it('deletes custom domain and clears all fields', async () => {
      const prisma = {
        workspaceMember: {
          findUnique: async () => ({ id: 'mem_owner', role: 'OWNER' }),
        },
        workspace: {
          update: async () => ({
            customDomain: null,
            customDomainVerified: false,
            customDomainVerificationToken: null,
          }),
        },
      } as unknown as PrismaService;

      const service = new MembersService(prisma);
      const res = await service.deleteCustomDomain('owner_1', 'ws_1');

      assert.deepEqual(res, {
        customDomain: null,
        verified: false,
        verificationToken: null,
        dnsRecordName: null,
        dnsRecordValue: null,
      });
    });
  });
});
