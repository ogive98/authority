import { IsString, MinLength } from 'class-validator';
import { IDENTITY_DEFAULTS } from './identity.constants';

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  currentPassword!: string;

  @IsString()
  @MinLength(IDENTITY_DEFAULTS.passwordMinLength)
  newPassword!: string;
}
