import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { NotificationDto, NotificationListResponse } from '@photopi/contracts';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AuthenticatedUser,
  JwtAuthGuard,
} from '../common/guards/jwt-auth.guard';
import { ListNotificationsQueryDto, MarkAllReadDto } from './notifications.dto';
import { NotificationsService } from './notifications.service';

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListNotificationsQueryDto,
  ): Promise<NotificationListResponse> {
    return this.notificationsService.listNotifications(user.id, {
      workspaceId: query.workspaceId,
      unreadOnly: query.unreadOnly === 'true',
    });
  }

  @Patch(':notificationId/read')
  markAsRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('notificationId') notificationId: string,
  ): Promise<NotificationDto> {
    return this.notificationsService.markAsRead(user.id, notificationId);
  }

  @Post('read-all')
  markAllAsRead(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MarkAllReadDto,
  ): Promise<{ updatedCount: number }> {
    return this.notificationsService.markAllAsRead(user.id, dto?.workspaceId);
  }

  @Delete(':notificationId')
  deleteNotification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('notificationId') notificationId: string,
  ): Promise<{ deleted: true }> {
    return this.notificationsService.deleteNotification(
      user.id,
      notificationId,
    );
  }
}
