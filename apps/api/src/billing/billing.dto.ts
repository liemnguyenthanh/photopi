import { IsNotEmpty, IsString } from 'class-validator';

export class CreateCheckoutDto {
  @IsString()
  @IsNotEmpty()
  workspaceId!: string;

  @IsString()
  @IsNotEmpty()
  planCode!: string;
}

export class WorkspaceBillingDto {
  @IsString()
  @IsNotEmpty()
  workspaceId!: string;
}
