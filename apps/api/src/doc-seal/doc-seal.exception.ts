import { HttpException } from '@nestjs/common';
import type { DocSealErrorCode } from './doc-seal.constants';

export class DocSealException extends HttpException {
  constructor(
    public readonly code: DocSealErrorCode,
    message: string,
    status: number,
  ) {
    super({ code, message }, status);
  }
}
