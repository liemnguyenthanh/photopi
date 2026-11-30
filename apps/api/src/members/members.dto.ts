import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class InviteMemberDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsIn(['ADMIN', 'MEMBER', 'REVIEWER'])
  role?: 'ADMIN' | 'MEMBER' | 'REVIEWER';
}

export class UpdateMemberRoleDto {
  @IsIn(['ADMIN', 'MEMBER', 'REVIEWER'])
  role!: 'ADMIN' | 'MEMBER' | 'REVIEWER';
}

export class SetCustomDomainDto {
  @IsString()
  @MinLength(3)
  @MaxLength(253)
  @Matches(
    /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/,
    {
      message:
        'customDomain must be a valid hostname (e.g. gallery.example.com)',
    },
  )
  customDomain!: string;
}
