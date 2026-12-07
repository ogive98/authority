import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Même format que provision-super-admin : 3–64, minuscules implicites. */
const SETUP_USERNAME = /^[a-z0-9][a-z0-9._-]{2,63}$/;

export class SetupSuperAdminDto {
  @Transform((params: { value?: unknown }) => {
    const value = params.value;
    return typeof value === 'string' ? value.trim().toLowerCase() : value;
  })
  @IsString()
  @Matches(SETUP_USERNAME, {
    message:
      'Identifiant invalide : 3 à 64 caractères, lettres/chiffres/._- (sans espace ni @).',
  })
  username!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}
