import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { WorkspaceDto, WorkspaceStatsDto } from '@photopi/contracts';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AuthenticatedUser,
  JwtAuthGuard,
} from '../common/guards/jwt-auth.guard';
import {
  CreateWorkspaceDto,
  UpdateWorkspaceBrandingDto,
} from './workspaces.dto';
import { WorkspacesService } from './workspaces.service';

@UseGuards(JwtAuthGuard)
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateWorkspaceDto,
  ): Promise<WorkspaceDto> {
    return this.workspacesService.createWorkspace(user.id, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser): Promise<WorkspaceDto[]> {
    return this.workspacesService.listWorkspaces(user.id);
  }

  @Patch(':workspaceId/branding')
  updateBranding(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
    @Body() dto: UpdateWorkspaceBrandingDto,
  ): Promise<WorkspaceDto> {
    return this.workspacesService.updateBranding(user.id, workspaceId, dto);
  }

  @Get(':workspaceId/stats')
  getStats(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
  ): Promise<WorkspaceStatsDto> {
    return this.workspacesService.getWorkspaceStats(user.id, workspaceId);
  }
}
