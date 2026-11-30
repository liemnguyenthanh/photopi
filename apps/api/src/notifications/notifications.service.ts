import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationDto, NotificationListResponse } from '@photopi/contracts';
import { Prisma } from '@photopi/database';
import { PrismaService } from '../prisma/prisma.service';

interface NotificationRecord {
  id: string;
  workspaceId: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  readAt: Date | null;
  metadata: unknown;
  createdAt: Date;
}

export interface CreateNotificationInput {
  workspaceId: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listNotifications(
    userId: string,
    options?: { workspaceId?: string; unreadOnly?: boolean },
  ): Promise<NotificationListResponse> {
    const baseWhere: Prisma.NotificationWhereInput = {
      userId,
      ...(options?.workspaceId ? { workspaceId: options.workspaceId } : {}),
    };

    const listWhere: Prisma.NotificationWhereInput = {
      ...baseWhere,
      ...(options?.unreadOnly ? { isRead: false } : {}),
    };

    const [records, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: listWhere,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({
        where: {
          ...baseWhere,
          isRead: false,
        },
      }),
    ]);

    return {
      items: records.map((record) => this.toDto(record)),
      unreadCount,
    };
  }

  async markAsRead(
    userId: string,
    notificationId: string,
  ): Promise<NotificationDto> {
    const existing = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });

    if (!existing || existing.userId !== userId) {
      throw new NotFoundException('Notification not found');
    }

    if (existing.isRead) {
      return this.toDto(existing);
    }

    const updated = await this.prisma.notification.update({
      where: { id: notificationId },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });

    return this.toDto(updated);
  }

  async markAllAsRead(
    userId: string,
    workspaceId?: string,
  ): Promise<{ updatedCount: number }> {
    const result = await this.prisma.notification.updateMany({
      where: {
        userId,
        isRead: false,
        ...(workspaceId ? { workspaceId } : {}),
      },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });

    return { updatedCount: result.count };
  }

  async deleteNotification(
    userId: string,
    notificationId: string,
  ): Promise<{ deleted: true }> {
    const existing = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });

    if (!existing || existing.userId !== userId) {
      throw new NotFoundException('Notification not found');
    }

    await this.prisma.notification.delete({
      where: { id: notificationId },
    });

    return { deleted: true };
  }

  async createNotification(
    input: CreateNotificationInput,
  ): Promise<NotificationDto> {
    const created = await this.prisma.notification.create({
      data: {
        workspaceId: input.workspaceId,
        userId: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        link: input.link ?? null,
        metadata: input.metadata
          ? (input.metadata as Prisma.InputJsonValue)
          : undefined,
      },
    });

    return this.toDto(created);
  }

  private toDto(record: NotificationRecord): NotificationDto {
    return {
      id: record.id,
      workspaceId: record.workspaceId,
      userId: record.userId,
      type: record.type,
      title: record.title,
      message: record.message,
      link: record.link ?? null,
      isRead: record.isRead,
      readAt: record.readAt ? record.readAt.toISOString() : null,
      metadata: (record.metadata as Record<string, unknown> | null) ?? null,
      createdAt: record.createdAt.toISOString(),
    };
  }
}
