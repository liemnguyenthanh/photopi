import { IsNotEmpty, IsString } from 'class-validator';

export class UnlockAlbumDto {
  @IsString()
  @IsNotEmpty()
  password!: string;
}
