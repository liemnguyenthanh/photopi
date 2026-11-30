import { IsOptional, IsString } from 'class-validator';

export class ListNotificationsQueryDto {
  @IsOptional()
  @IsString()
  workspaceId?: string;

  @IsOptional()
  @IsString()
  unreadOnly?: string;
}

export class MarkAllReadDto {
  @IsOptional()
  @IsString()
  workspaceId?: string;
}
