import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { FastifyReply } from 'fastify';
import { GoogleDriveAuthUrlDto, IntegrationDto } from '@photopi/contracts';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AuthenticatedUser,
  JwtAuthGuard,
} from '../common/guards/jwt-auth.guard';
import {
  GetGoogleDriveAuthUrlQueryDto,
  GoogleDriveCallbackBodyDto,
  GoogleDriveCallbackQueryDto,
} from './integrations.dto';
import { IntegrationsService } from './integrations.service';

@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly integrationsService: IntegrationsService) {}

  @UseGuards(JwtAuthGuard)
  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('workspaceId') workspaceId?: string,
  ): Promise<IntegrationDto[]> {
    return this.integrationsService.listIntegrations(user.id, workspaceId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('google-drive/auth-url')
  getGoogleDriveAuthUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetGoogleDriveAuthUrlQueryDto,
  ): Promise<GoogleDriveAuthUrlDto> {
    return this.integrationsService.createGoogleDriveAuthUrl(user.id, query);
  }

  @Get('google-drive/callback')
  async googleDriveCallbackGet(
    @Query() query: GoogleDriveCallbackQueryDto,
    @Res() res: FastifyReply,
  ): Promise<void> {
    const { integration, redirectUri } =
      await this.integrationsService.handleGoogleDriveCallbackGet(query);

    if (redirectUri) {
      const target = new URL(redirectUri);
      target.searchParams.set('integrationId', integration.id);
      target.searchParams.set('provider', integration.provider);
      target.searchParams.set('status', 'connected');
      res.status(302).redirect(target.toString());
      return;
    }

    res.send({ integration });
  }

  @UseGuards(JwtAuthGuard)
  @Post('google-drive/callback')
  googleDriveCallbackPost(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GoogleDriveCallbackBodyDto,
  ): Promise<IntegrationDto> {
    return this.integrationsService.handleGoogleDriveCallbackPost(user.id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/refresh')
  refresh(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<IntegrationDto> {
    return this.integrationsService.refreshIntegrationById(user.id, id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<IntegrationDto> {
    return this.integrationsService.revokeIntegration(user.id, id);
  }
}
