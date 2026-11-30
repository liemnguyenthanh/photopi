import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  AlbumApprovalOverviewDto,
  AlbumReviewerDto,
  AlbumRevisionDto,
} from '@photopi/contracts';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AuthenticatedUser,
  JwtAuthGuard,
} from '../common/guards/jwt-auth.guard';
import {
  AddReviewerDto,
  CreateRevisionDto,
  SubmitDecisionDto,
} from './approval.dto';
import { ApprovalService } from './approval.service';

@UseGuards(JwtAuthGuard)
@Controller('albums')
export class ApprovalController {
  constructor(private readonly approvalService: ApprovalService) {}

  @Get(':albumId/approval')
  getOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
  ): Promise<AlbumApprovalOverviewDto> {
    return this.approvalService.getOverview(user.id, albumId);
  }

  @Post(':albumId/reviewers')
  addReviewer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
    @Body() dto: AddReviewerDto,
  ): Promise<AlbumReviewerDto> {
    return this.approvalService.addReviewer(user.id, albumId, dto);
  }

  @Delete(':albumId/reviewers/:reviewerId')
  removeReviewer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
    @Param('reviewerId') reviewerId: string,
  ): Promise<{ removed: true }> {
    return this.approvalService.removeReviewer(user.id, albumId, reviewerId);
  }

  @Post(':albumId/approval/submit')
  submitForReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
  ): Promise<AlbumApprovalOverviewDto> {
    return this.approvalService.submitForReview(user.id, albumId);
  }

  @Post(':albumId/approval/decision')
  submitDecision(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
    @Body() dto: SubmitDecisionDto,
  ): Promise<AlbumApprovalOverviewDto> {
    return this.approvalService.submitDecision(
      user.id,
      user.email,
      albumId,
      dto,
    );
  }

  @Post(':albumId/revisions')
  createRevision(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
    @Body() dto: CreateRevisionDto,
  ): Promise<AlbumRevisionDto> {
    return this.approvalService.createRevision(user.id, albumId, dto);
  }

  @Get(':albumId/revisions')
  listRevisions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
  ): Promise<AlbumRevisionDto[]> {
    return this.approvalService.listRevisions(user.id, albumId);
  }
}
