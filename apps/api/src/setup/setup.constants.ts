export const SETUP_ERROR_CODES = {
  ALREADY_COMPLETED: 'SETUP.ALREADY_COMPLETED',
  USERNAME_TAKEN: 'SETUP.USERNAME_TAKEN',
  PASSWORD_POLICY: 'SETUP.PASSWORD_POLICY',
} as const;

export type SetupErrorCode =
  (typeof SETUP_ERROR_CODES)[keyof typeof SETUP_ERROR_CODES];

/** Mêmes valeurs que le seed / provision-super-admin : un seul compte canonique. */
export const SETUP_DEFAULTS = {
  email: 'superadmin@authority.local',
  displayName: 'Super Admin',
} as const;
