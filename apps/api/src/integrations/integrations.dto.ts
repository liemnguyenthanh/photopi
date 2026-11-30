import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class GetGoogleDriveAuthUrlQueryDto {
  @IsOptional()
  @IsString()
  workspaceId?: string;

  @IsOptional()
  @IsString()
  redirectUri?: string;
}

export class GoogleDriveCallbackQueryDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  error?: string;
}

export class GoogleDriveCallbackBodyDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsOptional()
  @IsString()
  workspaceId?: string;

  @IsOptional()
  @IsString()
  redirectUri?: string;
}
