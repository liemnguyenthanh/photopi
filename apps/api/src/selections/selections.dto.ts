import { IsOptional, IsString, MinLength } from 'class-validator';

export class SubmitSelectionDto {
  @IsOptional()
  @IsString()
  clientName?: string;

  @IsOptional()
  @IsString()
  clientEmail?: string;
}

export class CreateCommentDto {
  @IsString()
  @MinLength(1)
  content!: string;
}
