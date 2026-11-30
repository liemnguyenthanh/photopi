import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import {
  CustomDomainDto,
  InvitationStatus,
  WorkspaceInvitationDto,
  WorkspaceMemberDto,
  WorkspaceRole,
} from '@photopi/contracts';
import { PrismaService } from '../prisma/prisma.service';
import {
  InviteMemberDto,
  SetCustomDomainDto,
  UpdateMemberRoleDto,
} from './members.dto';

const INVITATION_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class MembersService {
  constructor(private readonly prisma: PrismaService) {}

  private toMemberDto(member: {
    id: string;
    workspaceId: string;
    userId: string;
    role: string;
    createdAt: Date;
    user: {
      email: string;
      name: string;
      avatarUrl: string | null;
    };
  }): WorkspaceMemberDto {
    return {
      id: member.id,
      workspaceId: member.workspaceId,
      userId: member.userId,
      email: member.user.email,
      name: member.user.name,
      avatarUrl: member.user.avatarUrl ?? null,
      role: member.role as WorkspaceRole,
      createdAt: member.createdAt.toISOString(),
    };
  }

  private toInvitationDto(invitation: {
    id: string;
    workspaceId: string;
    email: string;
    role: string;
    status: string;
    invitedById: string;
    expiresAt: Date;
    createdAt: Date;
  }): WorkspaceInvitationDto {
    return {
      id: invitation.id,
      workspaceId: invitation.workspaceId,
      email: invitation.email,
      role: invitation.role as WorkspaceRole,
      status: invitation.status as InvitationStatus,
      invitedById: invitation.invitedById,
      expiresAt: invitation.expiresAt.toISOString(),
      createdAt: invitation.createdAt.toISOString(),
    };
  }

  private toCustomDomainDto(workspace: {
    customDomain: string | null;
    customDomainVerified: boolean;
    customDomainVerificationToken: string | null;
  }): CustomDomainDto {
    const customDomain = workspace.customDomain ?? null;
    const verificationToken = workspace.customDomainVerificationToken ?? null;

    return {
      customDomain,
      verified: workspace.customDomainVerified,
      verificationToken,
      dnsRecordName: customDomain ? `_photopi-verify.${customDomain}` : null,
      dnsRecordValue: customDomain ? verificationToken : null,
    };
  }

  private async assertMembership(userId: string, workspaceId: string) {
    const membership = await this.prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId,
        },
      },
    });

    if (!membership) {
      throw new ForbiddenException('You do not have access to this workspace');
    }

    return membership;
  }

  private async assertAdminOrOwner(userId: string, workspaceId: string) {
    const membership = await this.assertMembership(userId, workspaceId);

    if (membership.role !== 'OWNER' && membership.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Only workspace owners or admins can perform this action',
      );
    }

    return membership;
  }

  async listMembers(
    userId: string,
    workspaceId: string,
  ): Promise<WorkspaceMemberDto[]> {
    await this.assertMembership(userId, workspaceId);

    const members = await this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: {
        user: {
          select: {
            email: true,
            name: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return members.map((m) => this.toMemberDto(m));
  }

  async inviteMember(
    userId: string,
    workspaceId: string,
    dto: InviteMemberDto,
  ): Promise<WorkspaceInvitationDto> {
    await this.assertAdminOrOwner(userId, workspaceId);

    const email = dto.email.trim().toLowerCase();
    const role: WorkspaceRole = dto.role ?? 'MEMBER';

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });

    if (existingUser) {
      const existingMember = await this.prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId,
            userId: existingUser.id,
          },
        },
      });

      if (existingMember) {
        throw new ConflictException(
          'User is already a member of this workspace',
        );
      }
    }

    const token = randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + INVITATION_EXPIRY_MS);

    const invitation = await this.prisma.workspaceInvitation.create({
      data: {
        workspaceId,
        email,
        role,
        token,
        status: 'PENDING',
        invitedById: userId,
        expiresAt,
      },
    });

    if (existingUser) {
      await this.prisma.notification.create({
        data: {
          workspaceId,
          userId: existingUser.id,
          type: 'WORKSPACE_INVITATION',
          title: 'Workspace Invitation',
          message: `You have been invited to join a workspace as ${role}.`,
          link: `/invitations/${token}`,
          metadata: {
            invitationId: invitation.id,
            token,
            role,
          },
        },
      });
    }

    return this.toInvitationDto(invitation);
  }

  async listInvitations(
    userId: string,
    workspaceId: string,
  ): Promise<WorkspaceInvitationDto[]> {
    await this.assertMembership(userId, workspaceId);

    const invitations = await this.prisma.workspaceInvitation.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
    });

    return invitations.map((inv) => this.toInvitationDto(inv));
  }

  async acceptInvitation(
    userId: string,
    token: string,
  ): Promise<WorkspaceMemberDto> {
    const invitation = await this.prisma.workspaceInvitation.findUnique({
      where: { token },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    if (invitation.status !== 'PENDING') {
      throw new BadRequestException('Invitation is no longer pending');
    }

    if (invitation.expiresAt <= new Date()) {
      throw new BadRequestException('Invitation has expired');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
      throw new ForbiddenException(
        'This invitation was sent to a different email address',
      );
    }

    const member = await this.prisma.$transaction(async (tx) => {
      const existingMember = await tx.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: invitation.workspaceId,
            userId,
          },
        },
        include: {
          user: {
            select: {
              email: true,
              name: true,
              avatarUrl: true,
            },
          },
        },
      });

      const createdOrExisting =
        existingMember ??
        (await tx.workspaceMember.create({
          data: {
            workspaceId: invitation.workspaceId,
            userId,
            role: invitation.role,
          },
          include: {
            user: {
              select: {
                email: true,
                name: true,
                avatarUrl: true,
              },
            },
          },
        }));

      await tx.workspaceInvitation.update({
        where: { id: invitation.id },
        data: {
          status: 'ACCEPTED',
          acceptedAt: new Date(),
        },
      });

      return createdOrExisting;
    });

    return this.toMemberDto(member);
  }

  async revokeInvitation(
    userId: string,
    workspaceId: string,
    invitationId: string,
  ): Promise<{ revoked: true }> {
    await this.assertAdminOrOwner(userId, workspaceId);

    const invitation = await this.prisma.workspaceInvitation.findFirst({
      where: { id: invitationId, workspaceId },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    if (invitation.status !== 'PENDING') {
      throw new BadRequestException('Only pending invitations can be revoked');
    }

    await this.prisma.workspaceInvitation.update({
      where: { id: invitationId },
      data: { status: 'REVOKED' },
    });

    return { revoked: true };
  }

  async updateMemberRole(
    userId: string,
    workspaceId: string,
    memberId: string,
    dto: UpdateMemberRoleDto,
  ): Promise<WorkspaceMemberDto> {
    await this.assertAdminOrOwner(userId, workspaceId);

    const member = await this.prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
      include: {
        user: {
          select: {
            email: true,
            name: true,
            avatarUrl: true,
          },
        },
      },
    });

    if (!member) {
      throw new NotFoundException('Workspace member not found');
    }

    if (member.role === 'OWNER') {
      throw new ForbiddenException(
        'Cannot change the role of the workspace owner',
      );
    }

    const updated = await this.prisma.workspaceMember.update({
      where: { id: memberId },
      data: { role: dto.role },
      include: {
        user: {
          select: {
            email: true,
            name: true,
            avatarUrl: true,
          },
        },
      },
    });

    return this.toMemberDto(updated);
  }

  async removeMember(
    userId: string,
    workspaceId: string,
    memberId: string,
  ): Promise<{ removed: true }> {
    await this.assertAdminOrOwner(userId, workspaceId);

    const member = await this.prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
    });

    if (!member) {
      throw new NotFoundException('Workspace member not found');
    }

    if (member.role === 'OWNER') {
      throw new ForbiddenException('Cannot remove the workspace owner');
    }

    await this.prisma.workspaceMember.delete({
      where: { id: memberId },
    });

    return { removed: true };
  }

  async getCustomDomain(
    userId: string,
    workspaceId: string,
  ): Promise<CustomDomainDto> {
    await this.assertMembership(userId, workspaceId);

    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        customDomain: true,
        customDomainVerified: true,
        customDomainVerificationToken: true,
      },
    });

    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    return this.toCustomDomainDto(workspace);
  }

  async setCustomDomain(
    userId: string,
    workspaceId: string,
    dto: SetCustomDomainDto,
  ): Promise<CustomDomainDto> {
    await this.assertAdminOrOwner(userId, workspaceId);

    const customDomain = dto.customDomain.trim().toLowerCase();

    const existing = await this.prisma.workspace.findUnique({
      where: { customDomain },
      select: { id: true },
    });

    if (existing && existing.id !== workspaceId) {
      throw new ConflictException(
        'Custom domain is already in use by another workspace',
      );
    }

    const verificationToken = `photopi-verify-${randomBytes(16).toString('hex')}`;

    const workspace = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        customDomain,
        customDomainVerified: false,
        customDomainVerificationToken: verificationToken,
      },
      select: {
        customDomain: true,
        customDomainVerified: true,
        customDomainVerificationToken: true,
      },
    });

    return this.toCustomDomainDto(workspace);
  }

  async verifyCustomDomain(
    userId: string,
    workspaceId: string,
  ): Promise<CustomDomainDto> {
    await this.assertAdminOrOwner(userId, workspaceId);

    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        customDomain: true,
        customDomainVerified: true,
        customDomainVerificationToken: true,
      },
    });

    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    if (!workspace.customDomain) {
      throw new BadRequestException(
        'No custom domain configured for this workspace',
      );
    }

    const updated = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: { customDomainVerified: true },
      select: {
        customDomain: true,
        customDomainVerified: true,
        customDomainVerificationToken: true,
      },
    });

    await this.prisma.notification.create({
      data: {
        workspaceId,
        userId,
        type: 'DOMAIN_VERIFIED',
        title: 'Custom Domain Verified',
        message: `Custom domain ${updated.customDomain} has been verified.`,
        metadata: {
          customDomain: updated.customDomain,
        },
      },
    });

    return this.toCustomDomainDto(updated);
  }

  async deleteCustomDomain(
    userId: string,
    workspaceId: string,
  ): Promise<CustomDomainDto> {
    await this.assertAdminOrOwner(userId, workspaceId);

    const workspace = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        customDomain: null,
        customDomainVerified: false,
        customDomainVerificationToken: null,
      },
      select: {
        customDomain: true,
        customDomainVerified: true,
        customDomainVerificationToken: true,
      },
    });

    return this.toCustomDomainDto(workspace);
  }
}
