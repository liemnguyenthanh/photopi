import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class AddReviewerDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  name?: string;
}

export class SubmitDecisionDto {
  @IsIn(['APPROVED', 'CHANGES_REQUESTED'])
  status!: 'APPROVED' | 'CHANGES_REQUESTED';

  @IsOptional()
  @IsString()
  comment?: string;
}

export class CreateRevisionDto {
  @IsString()
  @MinLength(1)
  title!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
