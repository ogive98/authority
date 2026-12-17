import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  PARTNER_HEADERS,
  PARTNER_HTTP_CODE,
} from './partner.constants';
import { PartnerSignatureService } from './partner-signature.service';

export type PartnerRequest = Request & {
  rawBody?: Buffer;
  partnerKeyId?: string;
};

function headerValue(req: Request, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0] ?? '';
  return typeof raw === 'string' ? raw : '';
}

function unauthenticated(): UnauthorizedException {
  return new UnauthorizedException({
    code: PARTNER_HTTP_CODE.unauthenticated,
    message: 'Signature de service absente ou invalide.',
  });
}

@Injectable()
export class PartnerSignatureGuard implements CanActivate {
  private readonly logger = new Logger(PartnerSignatureGuard.name);

  constructor(private readonly signatures: PartnerSignatureService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<PartnerRequest>();
    const keyId = headerValue(req, PARTNER_HEADERS.keyId);
    const timestamp = headerValue(req, PARTNER_HEADERS.timestamp);
    const nonce = headerValue(req, PARTNER_HEADERS.nonce);
    const signature = headerValue(req, PARTNER_HEADERS.signature);

    if (!keyId || !timestamp || !nonce || !signature) {
      throw unauthenticated();
    }

    const body = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.alloc(0);
    const result = this.signatures.verify({
      keyId,
      timestamp,
      nonce,
      signature,
      method: req.method,
      pathWithQuery: req.originalUrl,
      body,
    });

    if (!result.ok) {
      this.logger.warn(`Signed partner request rejected (${result.reason})`);
      throw unauthenticated();
    }

    req.partnerKeyId = result.keyId;
    return true;
  }
}
