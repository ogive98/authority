import {
  CallHandler,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import { LicenseAnchorService } from './license-anchor.service';
import { LicenseService } from './license.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const ALLOWED_PREFIXES = [
  '/api/v1/license',
  '/api/v1/identity',
  '/api/v1/health',
  '/api/super-admin',
];

/**
 * When the desktop app enforces licensing (AUTHORITY_LICENSE_ENFORCE=1) and
 * the instance has no valid license, business writes are refused while
 * reads, authentication, exports and license activation stay available.
 */
@Injectable()
export class LicenseWriteGuardInterceptor implements NestInterceptor {
  constructor(
    private readonly license: LicenseService,
    private readonly anchors: LicenseAnchorService,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    if (process.env.AUTHORITY_LICENSE_ENFORCE !== '1') {
      return next.handle();
    }
    if (context.getType<'http'>() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) {
      return next.handle();
    }
    const url = (req.originalUrl || req.url || '').split('?')[0];
    if (isAlwaysAllowed(url)) {
      return next.handle();
    }

    const snapshot = this.anchors.snapshot();
    if (snapshot.clockAnomaly) {
      throw readOnly(
        'LIC.TAMPER',
        'The system clock went backwards since the last run. Writes are locked until a valid license is activated.',
      );
    }

    let status: string | null = null;
    try {
      status = (await this.license.getStatus()).status;
    } catch {
      status = null;
    }
    if (status !== 'active' && status !== 'grace') {
      throw readOnly(
        status === 'expired' ? 'LIC.EXPIRED' : 'LIC.NOT_CONFIGURED',
        'The license is missing or expired. The application is read-only until a valid key is activated.',
      );
    }
    return next.handle();
  }
}

function isAlwaysAllowed(url: string): boolean {
  if (ALLOWED_PREFIXES.some((prefix) => url.startsWith(prefix))) {
    return true;
  }
  if (url === '/api/v1/organization/me/context') {
    return true;
  }
  if (/\/auth\//.test(url) || /\/login$/.test(url)) {
    return true;
  }
  if (/\/exports?(\/|$)/.test(url)) {
    return true;
  }
  return false;
}

function readOnly(code: string, message: string): HttpException {
  return new HttpException(
    { code, message, readOnly: true },
    HttpStatus.FORBIDDEN,
  );
}
