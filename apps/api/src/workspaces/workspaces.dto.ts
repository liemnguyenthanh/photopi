import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateWorkspaceDto {
  @IsString()
  @MinLength(1)
  name!: string;
}

export class UpdateWorkspaceBrandingDto {
  @IsOptional()
  @ValidateIf((o) => o.brandName !== null && o.brandName !== undefined)
  @IsString()
  @MaxLength(100)
  brandName?: string | null;

  @IsOptional()
  @ValidateIf((o) => o.brandLogoUrl !== null && o.brandLogoUrl !== undefined)
  @IsString()
  @MaxLength(500)
  brandLogoUrl?: string | null;

  @IsOptional()
  @ValidateIf(
    (o) => o.brandPrimaryColor !== null && o.brandPrimaryColor !== undefined,
  )
  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$/, {
    message: 'Primary color must be a valid hex color (e.g. #f59e0b)',
  })
  brandPrimaryColor?: string | null;
}
