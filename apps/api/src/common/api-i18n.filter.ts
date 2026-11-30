import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Request } from 'express';
import {
  resolveApiLocale,
  translateApiMessage,
  translateApiMessages,
} from './api-i18n';

/**
 * Localizes HTTP error payloads for Italian clients without touching the
 * hundreds of throw sites. French stays the default when no locale is sent.
 */
@Catch()
export class ApiI18nExceptionFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    if (!(exception instanceof HttpException)) {
      super.catch(exception, host);
      return;
    }

    const req = host.switchToHttp().getRequest<Request>();
    const locale = resolveApiLocale(req);
    if (locale !== 'it') {
      super.catch(exception, host);
      return;
    }

    const response = exception.getResponse();
    if (typeof response === 'string') {
      super.catch(
        new HttpException(
          translateApiMessage(response, locale),
          exception.getStatus(),
        ),
        host,
      );
      return;
    }

    if (response && typeof response === 'object' && 'message' in response) {
      const payload = response as { message?: unknown };
      payload.message = translateApiMessages(payload.message, locale);
    }
    super.catch(exception, host);
  }
}
