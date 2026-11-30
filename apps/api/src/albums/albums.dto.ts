import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class AlbumSourceDto {
  @IsString()
  @IsIn(['google_drive'])
  provider!: 'google_drive';

  @IsString()
  @IsNotEmpty({ message: 'Google Drive folder URL is required' })
  folderUrl!: string;
}

export class CreateAlbumDto {
  @IsString()
  @IsNotEmpty({ message: 'Album name is required' })
  name!: string;

  @IsOptional()
  @IsString()
  workspaceId?: string;

  @ValidateNested()
  @Type(() => AlbumSourceDto)
  source!: AlbumSourceDto;
}

export class UpdateAlbumDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @ValidateIf((o) => o.password !== null && o.password !== undefined)
  @IsString()
  @MinLength(1)
  password?: string | null;

  @IsOptional()
  @ValidateIf((o) => o.expiresAt !== null && o.expiresAt !== undefined)
  @IsDateString()
  expiresAt?: string | null;
}
