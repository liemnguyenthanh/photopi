import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  CustomDomainDto,
  WorkspaceInvitationDto,
  WorkspaceMemberDto,
} from '@photopi/contracts';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AuthenticatedUser,
  JwtAuthGuard,
} from '../common/guards/jwt-auth.guard';
import {
  InviteMemberDto,
  SetCustomDomainDto,
  UpdateMemberRoleDto,
} from './members.dto';
import { MembersService } from './members.service';

@UseGuards(JwtAuthGuard)
@Controller()
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  @Get('workspaces/:workspaceId/members')
  listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
  ): Promise<WorkspaceMemberDto[]> {
    return this.membersService.listMembers(user.id, workspaceId);
  }

  @Post('workspaces/:workspaceId/members/invite')
  inviteMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
    @Body() dto: InviteMemberDto,
  ): Promise<WorkspaceInvitationDto> {
    return this.membersService.inviteMember(user.id, workspaceId, dto);
  }

  @Get('workspaces/:workspaceId/invitations')
  listInvitations(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
  ): Promise<WorkspaceInvitationDto[]> {
    return this.membersService.listInvitations(user.id, workspaceId);
  }

  @Post('invitations/:token/accept')
  acceptInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('token') token: string,
  ): Promise<WorkspaceMemberDto> {
    return this.membersService.acceptInvitation(user.id, token);
  }

  @Delete('workspaces/:workspaceId/invitations/:invitationId')
  revokeInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
    @Param('invitationId') invitationId: string,
  ): Promise<{ revoked: true }> {
    return this.membersService.revokeInvitation(
      user.id,
      workspaceId,
      invitationId,
    );
  }

  @Patch('workspaces/:workspaceId/members/:memberId/role')
  updateMemberRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
    @Param('memberId') memberId: string,
    @Body() dto: UpdateMemberRoleDto,
  ): Promise<WorkspaceMemberDto> {
    return this.membersService.updateMemberRole(
      user.id,
      workspaceId,
      memberId,
      dto,
    );
  }

  @Delete('workspaces/:workspaceId/members/:memberId')
  removeMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
    @Param('memberId') memberId: string,
  ): Promise<{ removed: true }> {
    return this.membersService.removeMember(user.id, workspaceId, memberId);
  }

  @Get('workspaces/:workspaceId/domain')
  getCustomDomain(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
  ): Promise<CustomDomainDto> {
    return this.membersService.getCustomDomain(user.id, workspaceId);
  }

  @Put('workspaces/:workspaceId/domain')
  setCustomDomain(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
    @Body() dto: SetCustomDomainDto,
  ): Promise<CustomDomainDto> {
    return this.membersService.setCustomDomain(user.id, workspaceId, dto);
  }

  @Post('workspaces/:workspaceId/domain/verify')
  verifyCustomDomain(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
  ): Promise<CustomDomainDto> {
    return this.membersService.verifyCustomDomain(user.id, workspaceId);
  }

  @Delete('workspaces/:workspaceId/domain')
  deleteCustomDomain(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
  ): Promise<CustomDomainDto> {
    return this.membersService.deleteCustomDomain(user.id, workspaceId);
  }
}
