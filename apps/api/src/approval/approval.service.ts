import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AlbumApprovalOverviewDto,
  AlbumReviewerDto,
  AlbumRevisionDto,
  ApprovalHistoryDto,
  ApprovalStatus,
  ReviewerStatus,
} from '@photopi/contracts';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddReviewerDto,
  CreateRevisionDto,
  SubmitDecisionDto,
} from './approval.dto';

@Injectable()
export class ApprovalService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertAlbumAccess(userId: string, albumId: string) {
    const album = await this.prisma.album.findUnique({
      where: { id: albumId },
    });
    if (!album) {
      throw new NotFoundException('Album not found');
    }

    const membership = await this.prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: album.workspaceId,
          userId,
        },
      },
    });
    if (!membership) {
      throw new ForbiddenException('You do not have access to this workspace');
    }

    return album;
  }

  private toReviewerDto(reviewer: {
    id: string;
    albumId: string;
    userId: string | null;
    email: string;
    name: string | null;
    status: string;
    comment: string | null;
    reviewedAt: Date | null;
    createdAt: Date;
  }): AlbumReviewerDto {
    return {
      id: reviewer.id,
      albumId: reviewer.albumId,
      userId: reviewer.userId,
      email: reviewer.email,
      name: reviewer.name,
      status: reviewer.status as ReviewerStatus,
      comment: reviewer.comment,
      reviewedAt: reviewer.reviewedAt
        ? reviewer.reviewedAt.toISOString()
        : null,
      createdAt: reviewer.createdAt.toISOString(),
    };
  }

  private toRevisionDto(revision: {
    id: string;
    albumId: string;
    revisionNumber: number;
    title: string;
    notes: string | null;
    status: string;
    createdById: string;
    createdAt: Date;
  }): AlbumRevisionDto {
    return {
      id: revision.id,
      albumId: revision.albumId,
      revisionNumber: revision.revisionNumber,
      title: revision.title,
      notes: revision.notes,
      status: revision.status as ApprovalStatus,
      createdById: revision.createdById,
      createdAt: revision.createdAt.toISOString(),
    };
  }

  private toHistoryDto(entry: {
    id: string;
    albumId: string;
    revisionId: string | null;
    actorId: string | null;
    actorEmail: string | null;
    action: string;
    comment: string | null;
    createdAt: Date;
  }): ApprovalHistoryDto {
    return {
      id: entry.id,
      albumId: entry.albumId,
      revisionId: entry.revisionId,
      actorId: entry.actorId,
      actorEmail: entry.actorEmail,
      action: entry.action,
      comment: entry.comment,
      createdAt: entry.createdAt.toISOString(),
    };
  }

  async getOverview(
    userId: string,
    albumId: string,
  ): Promise<AlbumApprovalOverviewDto> {
    const album = await this.assertAlbumAccess(userId, albumId);

    const [reviewers, revisions, history] = await Promise.all([
      this.prisma.albumReviewer.findMany({
        where: { albumId },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.albumRevision.findMany({
        where: { albumId },
        orderBy: { revisionNumber: 'desc' },
      }),
      this.prisma.approvalHistory.findMany({
        where: { albumId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      albumId: album.id,
      approvalStatus: album.approvalStatus as ApprovalStatus,
      currentRevision: album.currentRevision,
      reviewers: reviewers.map((r) => this.toReviewerDto(r)),
      revisions: revisions.map((rev) => this.toRevisionDto(rev)),
      history: history.map((h) => this.toHistoryDto(h)),
    };
  }

  async addReviewer(
    userId: string,
    albumId: string,
    dto: AddReviewerDto,
  ): Promise<AlbumReviewerDto> {
    const album = await this.assertAlbumAccess(userId, albumId);
    const email = dto.email.trim().toLowerCase();
    const trimmedName = dto.name?.trim() || null;

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    const reviewer = await this.prisma.albumReviewer.upsert({
      where: {
        albumId_email: {
          albumId,
          email,
        },
      },
      create: {
        albumId,
        email,
        name: trimmedName ?? existingUser?.name ?? null,
        userId: existingUser?.id ?? null,
        status: 'PENDING',
      },
      update: {
        name: trimmedName !== null ? trimmedName : undefined,
        userId: existingUser?.id ?? undefined,
      },
    });

    await this.prisma.approvalHistory.create({
      data: {
        albumId,
        actorId: userId,
        action: 'REVIEWER_ADDED',
        comment: email,
      },
    });

    if (reviewer.userId) {
      await this.prisma.notification.create({
        data: {
          workspaceId: album.workspaceId,
          userId: reviewer.userId,
          type: 'REVIEW_REQUESTED',
          title: 'Review requested',
          message: `You were added as a reviewer for "${album.name}".`,
          link: `/albums/${albumId}`,
          metadata: { albumId, reviewerId: reviewer.id },
        },
      });
    }

    return this.toReviewerDto(reviewer);
  }

  async removeReviewer(
    userId: string,
    albumId: string,
    reviewerId: string,
  ): Promise<{ removed: true }> {
    await this.assertAlbumAccess(userId, albumId);

    const reviewer = await this.prisma.albumReviewer.findUnique({
      where: { id: reviewerId },
    });
    if (!reviewer || reviewer.albumId !== albumId) {
      throw new NotFoundException('Reviewer not found');
    }

    await this.prisma.albumReviewer.delete({
      where: { id: reviewerId },
    });

    return { removed: true };
  }

  async submitForReview(
    userId: string,
    albumId: string,
  ): Promise<AlbumApprovalOverviewDto> {
    const album = await this.assertAlbumAccess(userId, albumId);

    await this.prisma.album.update({
      where: { id: albumId },
      data: { approvalStatus: 'IN_REVIEW' },
    });

    await this.prisma.approvalHistory.create({
      data: {
        albumId,
        actorId: userId,
        action: 'SUBMITTED_FOR_REVIEW',
      },
    });

    const reviewers = await this.prisma.albumReviewer.findMany({
      where: { albumId },
    });

    const linkedReviewers = reviewers.filter(
      (r): r is typeof r & { userId: string } => Boolean(r.userId),
    );
    await Promise.all(
      linkedReviewers.map((r) =>
        this.prisma.notification.create({
          data: {
            workspaceId: album.workspaceId,
            userId: r.userId,
            type: 'REVIEW_REQUESTED',
            title: 'Album submitted for review',
            message: `"${album.name}" is ready for your review.`,
            link: `/albums/${albumId}`,
            metadata: { albumId },
          },
        }),
      ),
    );

    return this.getOverview(userId, albumId);
  }

  async submitDecision(
    userId: string,
    userEmail: string,
    albumId: string,
    dto: SubmitDecisionDto,
  ): Promise<AlbumApprovalOverviewDto> {
    const album = await this.assertAlbumAccess(userId, albumId);
    const normalizedEmail = userEmail.trim().toLowerCase();
    const now = new Date();
    const comment = dto.comment?.trim() || null;

    const reviewers = await this.prisma.albumReviewer.findMany({
      where: { albumId },
      orderBy: { createdAt: 'asc' },
    });

    const matchingReviewer = reviewers.find(
      (r) =>
        r.userId === userId || r.email.trim().toLowerCase() === normalizedEmail,
    );

    let updatedReviewers = reviewers;
    if (matchingReviewer) {
      const updated = await this.prisma.albumReviewer.update({
        where: { id: matchingReviewer.id },
        data: {
          userId: matchingReviewer.userId ?? userId,
          status: dto.status,
          comment,
          reviewedAt: now,
        },
      });
      updatedReviewers = reviewers.map((r) =>
        r.id === matchingReviewer.id ? updated : r,
      );
    }

    let nextApprovalStatus: ApprovalStatus;
    if (
      dto.status === 'CHANGES_REQUESTED' ||
      updatedReviewers.some((r) => r.status === 'CHANGES_REQUESTED')
    ) {
      nextApprovalStatus = 'CHANGES_REQUESTED';
    } else if (
      updatedReviewers.length >= 1 &&
      updatedReviewers.every((r) => r.status === 'APPROVED')
    ) {
      nextApprovalStatus = 'APPROVED';
    } else if (updatedReviewers.length === 0 && dto.status === 'APPROVED') {
      nextApprovalStatus = 'APPROVED';
    } else {
      nextApprovalStatus = 'IN_REVIEW';
    }

    await this.prisma.album.update({
      where: { id: albumId },
      data: { approvalStatus: nextApprovalStatus },
    });

    await this.prisma.approvalHistory.create({
      data: {
        albumId,
        actorId: userId,
        actorEmail: normalizedEmail,
        action: dto.status,
        comment,
      },
    });

    await this.prisma.notification.create({
      data: {
        workspaceId: album.workspaceId,
        userId: album.createdBy,
        type: 'APPROVAL_DECISION',
        title:
          dto.status === 'APPROVED'
            ? 'Album approved'
            : 'Changes requested on album',
        message:
          dto.status === 'APPROVED'
            ? `${normalizedEmail} approved "${album.name}".`
            : `${normalizedEmail} requested changes on "${album.name}".`,
        link: `/albums/${albumId}`,
        metadata: {
          albumId,
          decision: dto.status,
          approvalStatus: nextApprovalStatus,
        },
      },
    });

    return this.getOverview(userId, albumId);
  }

  async createRevision(
    userId: string,
    albumId: string,
    dto: CreateRevisionDto,
  ): Promise<AlbumRevisionDto> {
    const album = await this.assertAlbumAccess(userId, albumId);
    const nextRevisionNumber = album.currentRevision + 1;
    const title = dto.title.trim();
    const notes = dto.notes?.trim() || null;

    const revision = await this.prisma.albumRevision.create({
      data: {
        albumId,
        revisionNumber: nextRevisionNumber,
        title,
        notes,
        status: 'IN_REVIEW',
        createdById: userId,
      },
    });

    await this.prisma.album.update({
      where: { id: albumId },
      data: {
        currentRevision: nextRevisionNumber,
        approvalStatus: 'IN_REVIEW',
      },
    });

    await this.prisma.albumReviewer.updateMany({
      where: { albumId },
      data: {
        status: 'PENDING',
        comment: null,
        reviewedAt: null,
      },
    });

    await this.prisma.approvalHistory.create({
      data: {
        albumId,
        revisionId: revision.id,
        actorId: userId,
        action: 'REVISION_CREATED',
        comment: title,
      },
    });

    const reviewers = await this.prisma.albumReviewer.findMany({
      where: { albumId },
    });

    const linkedReviewers = reviewers.filter(
      (r): r is typeof r & { userId: string } => Boolean(r.userId),
    );
    await Promise.all(
      linkedReviewers.map((r) =>
        this.prisma.notification.create({
          data: {
            workspaceId: album.workspaceId,
            userId: r.userId,
            type: 'REVISION_CREATED',
            title: `New revision v${nextRevisionNumber}`,
            message: `Revision "${title}" was created for "${album.name}".`,
            link: `/albums/${albumId}`,
            metadata: {
              albumId,
              revisionId: revision.id,
              revisionNumber: nextRevisionNumber,
            },
          },
        }),
      ),
    );

    return this.toRevisionDto(revision);
  }

  async listRevisions(
    userId: string,
    albumId: string,
  ): Promise<AlbumRevisionDto[]> {
    await this.assertAlbumAccess(userId, albumId);

    const revisions = await this.prisma.albumRevision.findMany({
      where: { albumId },
      orderBy: { revisionNumber: 'desc' },
    });

    return revisions.map((rev) => this.toRevisionDto(rev));
  }
}
