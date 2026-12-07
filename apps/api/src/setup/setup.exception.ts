import { HttpException } from '@nestjs/common';
import type { SetupErrorCode } from './setup.constants';

export class SetupException extends HttpException {
  constructor(
    public readonly code: SetupErrorCode,
    message: string,
    status: number,
  ) {
    super({ code, message }, status);
  }
}
