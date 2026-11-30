import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import {
  WorkspaceDto,
  WorkspaceRole,
  WorkspaceStatsDto,
} from '@photopi/contracts';
import { slugify } from '@photopi/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateWorkspaceDto,
  UpdateWorkspaceBrandingDto,
} from './workspaces.dto';

function normalizeOptionalString(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}

  private toWorkspaceDto(
    workspace: {
      id: string;
      name: string;
      slug: string;
      brandName: string | null;
      brandLogoUrl: string | null;
      brandPrimaryColor: string | null;
      createdAt: Date;
    },
    role: WorkspaceRole,
  ): WorkspaceDto {
    return {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      role,
      branding: {
        brandName: workspace.brandName ?? null,
        brandLogoUrl: workspace.brandLogoUrl ?? null,
        brandPrimaryColor: workspace.brandPrimaryColor ?? null,
      },
      createdAt: workspace.createdAt.toISOString(),
    };
  }

  async createWorkspace(
    userId: string,
    dto: CreateWorkspaceDto,
  ): Promise<WorkspaceDto> {
    const name = dto.name.trim();
    const slug = `${slugify(name)}-${randomBytes(3).toString('hex')}`;

    const workspace = await this.prisma.workspace.create({
      data: {
        name,
        slug,
        ownerId: userId,
        members: {
          create: {
            userId,
            role: 'OWNER',
          },
        },
      },
    });

    return this.toWorkspaceDto(workspace, 'OWNER');
  }

  async listWorkspaces(userId: string): Promise<WorkspaceDto[]> {
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId },
      include: { workspace: true },
      orderBy: { createdAt: 'asc' },
    });

    return memberships.map((m) =>
      this.toWorkspaceDto(m.workspace, m.role as WorkspaceRole),
    );
  }

  async updateBranding(
    userId: string,
    workspaceId: string,
    dto: UpdateWorkspaceBrandingDto,
  ): Promise<WorkspaceDto> {
    await this.assertMembership(userId, workspaceId);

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

    const workspace = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        brandName: normalizeOptionalString(dto.brandName),
        brandLogoUrl: normalizeOptionalString(dto.brandLogoUrl),
        brandPrimaryColor: normalizeOptionalString(dto.brandPrimaryColor),
      },
    });

    return this.toWorkspaceDto(workspace, membership.role as WorkspaceRole);
  }

  async getWorkspaceStats(
    userId: string,
    workspaceId: string,
  ): Promise<WorkspaceStatsDto> {
    await this.assertMembership(userId, workspaceId);

    const now = new Date();
    const [
      totalAlbums,
      readyAlbums,
      importingAlbums,
      failedAlbums,
      publicAlbums,
      expiredAlbums,
      protectedAlbums,
      photoAggregate,
      totalSelectionSessions,
      submittedSessions,
      totalSelectedPhotos,
      totalComments,
    ] = await Promise.all([
      this.prisma.album.count({ where: { workspaceId } }),
      this.prisma.album.count({ where: { workspaceId, status: 'READY' } }),
      this.prisma.album.count({ where: { workspaceId, status: 'IMPORTING' } }),
      this.prisma.album.count({ where: { workspaceId, status: 'FAILED' } }),
      this.prisma.album.count({ where: { workspaceId, isPublic: true } }),
      this.prisma.album.count({
        where: { workspaceId, expiresAt: { lte: now } },
      }),
      this.prisma.album.count({
        where: { workspaceId, passwordHash: { not: null } },
      }),
      this.prisma.album.aggregate({
        where: { workspaceId },
        _sum: { totalPhotos: true },
      }),
      this.prisma.selectionSession.count({
        where: { album: { workspaceId } },
      }),
      this.prisma.selectionSession.count({
        where: { album: { workspaceId }, status: 'SUBMITTED' },
      }),
      this.prisma.selection.count({
        where: { status: 'SELECTED', session: { album: { workspaceId } } },
      }),
      this.prisma.comment.count({
        where: { album: { workspaceId } },
      }),
    ]);

    return {
      totalAlbums,
      readyAlbums,
      importingAlbums,
      failedAlbums,
      publicAlbums,
      expiredAlbums,
      protectedAlbums,
      totalPhotos: photoAggregate._sum.totalPhotos ?? 0,
      totalSelectionSessions,
      submittedSessions,
      totalSelectedPhotos,
      totalComments,
    };
  }

  async assertMembership(userId: string, workspaceId: string): Promise<void> {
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
  }

  async resolveWorkspaceId(
    userId: string,
    requestedWorkspaceId?: string,
  ): Promise<string> {
    if (requestedWorkspaceId) {
      await this.assertMembership(userId, requestedWorkspaceId);
      return requestedWorkspaceId;
    }

    const membership = await this.prisma.workspaceMember.findFirst({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });

    if (!membership) {
      throw new NotFoundException('No workspace found for user');
    }

    return membership.workspaceId;
  }
}
