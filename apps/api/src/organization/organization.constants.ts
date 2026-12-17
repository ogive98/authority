export const TENANCY_HEADERS = {
  companyId: 'x-authority-company-id',
  siteId: 'x-authority-site-id',
} as const;

export const TENANCY_COOKIES = {
  companyId: 'authority_company_id',
  siteId: 'authority_site_id',
} as const;

export const ORG_ERROR_CODES = {
  CONTEXT_FORBIDDEN: 'ORG.CONTEXT_FORBIDDEN',
  COMPANY_NOT_FOUND: 'ORG.COMPANY_NOT_FOUND',
  SITE_NOT_FOUND: 'ORG.SITE_NOT_FOUND',
  SITE_CODE_EXISTS: 'ORG.SITE_CODE_EXISTS',
  RETIRE_DISABLED: 'ORG.RETIRE_DISABLED',
  RETIRE_SELF: 'ORG.RETIRE_SELF',
  RETIRE_CONFIRMATION: 'ORG.RETIRE_CONFIRMATION',
  COMPANY_HAS_DATA: 'ORG.COMPANY_HAS_DATA',
  LAST_COMPANY: 'ORG.LAST_COMPANY',
} as const;

/** Opt-in runtime flag required to enable the guarded company retirement route. */
export const COMPANY_RETIRE_ENV_FLAG = 'AUTHORITY_ALLOW_COMPANY_RETIRE';

/** Typed confirmation phrase required by the guarded company retirement route. */
export const COMPANY_RETIRE_CONFIRM_PHRASE = 'RETIRER';

export type OrgErrorCode =
  (typeof ORG_ERROR_CODES)[keyof typeof ORG_ERROR_CODES];

export interface TenancyContext {
  companyId: string;
  siteId?: string;
}
