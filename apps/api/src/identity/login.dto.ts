import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { IDENTITY_DEFAULTS } from './identity.constants';

/** E-mail complet, ou identifiant/username (3–64 : lettres, chiffres, . _ -). */
const LOGIN_IDENTIFIER =
  /^(?:[^\s@]+@[^\s@]+|[A-Za-z0-9][A-Za-z0-9._-]{2,63})$/;

export class LoginDto {
  /** Champ nommé « email » pour compatibilité ; accepte aussi un username. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(200)
  @Matches(LOGIN_IDENTIFIER, { message: 'Identifiant invalide.' })
  email!: string;

  @IsString()
  @MinLength(IDENTITY_DEFAULTS.passwordMinLength)
  password!: string;
}
