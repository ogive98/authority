import 'reflect-metadata';
import { ExecutionContext, ValidationPipe } from '@nestjs/common';
import {
  GUARDS_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { IamUser } from '@prisma/client';
import type { Request } from 'express';

import {
  THROTTLER_LIMIT,
  THROTTLER_TTL,
} from '@nestjs/throttler/dist/throttler.constants';
import {
  DocSealController,
  VerifyFileDto,
  VerifyPayloadDto,
  VerifyUidDto,
} from './doc-seal.controller';
import { SessionGuard } from '../identity/session.guard';
import { IDENTITY_COOKIE_NAME } from '../identity/identity.constants';

function requestBody(body: unknown): Request {
  return {
    body,
    headers: { 'x-company-id': 'irrelevant-company' },
  } as unknown as Request;
}

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
const pdf = { buffer: Buffer.from('%PDF-test') };

function controller() {
  const service = {
    verifyPayload: jest.fn(),
    verifyUid: jest.fn(),
    verifyFile: jest.fn(),
  };
  return { service, controller: new DocSealController(service as never) };
}

function contextFor(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as ExecutionContext;
}

describe('DocSeal verification route contracts (no HTTP listener)', () => {
  it.each([
    ['verifyByPayloadAuth', 'verify-auth', 30],
    ['verifyByUidAuth', 'verify-uid-auth', 30],
    ['verifyFileAuth', 'verify-file-auth', 10],
  ] as const)(
    'protects %s with the real session guard and public-equivalent throttling',
    (method, path, limit) => {
      const handler = DocSealController.prototype[method];
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        SessionGuard,
      ]);
      expect(Reflect.getMetadata(`${THROTTLER_LIMIT}default`, handler)).toBe(
        limit,
      );
      expect(Reflect.getMetadata(`${THROTTLER_TTL}default`, handler)).toBe(
        60_000,
      );
      const metadata = Reflect.getMetadata(
        ROUTE_ARGS_METADATA,
        DocSealController,
        method,
      ) as Record<
        string,
        {
          factory?: (data: unknown, context: ExecutionContext) => unknown;
        }
      >;
      const custom = Object.values(metadata).find(
        (argument) => argument.factory,
      );
      const user = { id: 'session-user' };
      expect(
        custom?.factory?.(
          undefined,
          contextFor({ user, body: { userId: 'forged' } }),
        ),
      ).toBe(user);
    },
  );

  it.each([
    ['verifyByPayload', 'verify', 30],
    ['verifyByUid', 'verify-uid', 30],
    ['verifyFile', 'verify-file', 10],
  ] as const)('retains public throttling on %s', (method, path, limit) => {
    const handler = DocSealController.prototype[method];
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
    expect(Reflect.getMetadata(`${THROTTLER_LIMIT}default`, handler)).toBe(
      limit,
    );
    expect(Reflect.getMetadata(`${THROTTLER_TTL}default`, handler)).toBe(
      60_000,
    );
  });

  it('passes only CurrentUser identity on authenticated routes, never on public routes', async () => {
    const f = controller();
    const user = { id: 'session-user' } as IamUser;
    await f.controller.verifyByPayload({ d: 'payload' });
    expect(f.service.verifyPayload).toHaveBeenLastCalledWith('payload');
    await f.controller.verifyByUid({ uid: 'FA-1' });
    expect(f.service.verifyUid).toHaveBeenLastCalledWith('FA-1');
    await f.controller.verifyFile(
      pdf,
      { uid: 'FA-1' },
      requestBody({ uid: 'FA-1' }),
    );
    expect(f.service.verifyFile).toHaveBeenLastCalledWith(
      pdf.buffer,
      'FA-1',
      undefined,
      undefined,
    );
    await f.controller.verifyByPayloadAuth({ d: 'payload' }, user);
    expect(f.service.verifyPayload).toHaveBeenLastCalledWith(
      'payload',
      'session-user',
    );
    await f.controller.verifyByUidAuth({ uid: 'FA-1' }, user);
    expect(f.service.verifyUid).toHaveBeenLastCalledWith(
      'FA-1',
      undefined,
      'session-user',
    );
    await f.controller.verifyFileAuth(
      pdf,
      { uid: 'FA-1' },
      user,
      requestBody({ uid: 'FA-1' }),
    );
    expect(f.service.verifyFile).toHaveBeenLastCalledWith(
      pdf.buffer,
      'FA-1',
      'session-user',
      undefined,
    );
    await f.controller.verifyFile(
      pdf,
      { d: 'payload' },
      requestBody({ d: 'payload' }),
    );
    expect(f.service.verifyFile).toHaveBeenLastCalledWith(
      pdf.buffer,
      undefined,
      undefined,
      'payload',
    );
    await f.controller.verifyFileAuth(
      pdf,
      { d: 'payload' },
      user,
      requestBody({ d: 'payload' }),
    );
    expect(f.service.verifyFile).toHaveBeenLastCalledWith(
      pdf.buffer,
      undefined,
      'session-user',
      'payload',
    );
  });

  it.each([undefined, [], {}, 12, null, 'x'.repeat(121), '   '])(
    'rejects invalid UID queries: %j',
    async (uid) => {
      await expect(
        pipe.transform({ uid }, { type: 'query', metatype: VerifyUidDto }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it.each([[], {}, 12, null, 'x'.repeat(121), '   '])(
    'rejects malformed multipart UID values: %j',
    async (uid) => {
      await expect(
        pipe.transform({ uid }, { type: 'body', metatype: VerifyFileDto }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it.each([undefined, [], {}, 12, null, '', 'x'.repeat(2049)])(
    'rejects malformed/oversized d: %j',
    async (d) => {
      await expect(
        pipe.transform({ d }, { type: 'query', metatype: VerifyPayloadDto }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it.each([[], {}, 12, null, '', 'x'.repeat(2049)])(
    'rejects malformed multipart QR values: %j',
    async (d) => {
      await expect(
        pipe.transform({ d }, { type: 'body', metatype: VerifyFileDto }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it('accepts a file without UID and enforces UID and payload length boundaries', async () => {
    expect(
      await pipe.transform({}, { type: 'body', metatype: VerifyFileDto }),
    ).toEqual({});
    expect(
      await pipe.transform(
        { uid: 'x'.repeat(120) },
        { type: 'query', metatype: VerifyUidDto },
      ),
    ).toMatchObject({ uid: 'x'.repeat(120) });
    expect(
      await pipe.transform(
        { d: 'x'.repeat(2048) },
        { type: 'query', metatype: VerifyPayloadDto },
      ),
    ).toMatchObject({ d: 'x'.repeat(2048) });
  });

  it('rejects injected user/company fields', async () => {
    for (const body of [
      { uid: 'FA-1', userId: 'forged' },
      { uid: 'FA-1', companyId: 'forged' },
    ]) {
      await expect(
        pipe.transform(body, { type: 'body', metatype: VerifyFileDto }),
      ).rejects.toMatchObject({ status: 400 });
    }
  });

  it('rejects non-object/array bodies and missing files without calling verification', async () => {
    const f = controller();
    for (const body of [[], ['FA-1'], 'FA-1', null]) {
      await expect(
        (async () => {
          const dto = (await pipe.transform(body, {
            type: 'body',
            metatype: VerifyFileDto,
          })) as VerifyFileDto;
          return f.controller.verifyFile(pdf, dto, requestBody(body));
        })(),
      ).rejects.toMatchObject({ status: 400 });
    }
    expect(() =>
      f.controller.verifyFile(undefined, {}, requestBody({})),
    ).toThrow();
    expect(f.service.verifyFile).not.toHaveBeenCalled();
  });

  it('the actual SessionGuard denies anonymous/expired sessions and supplies the authenticated user', async () => {
    const sessions = {
      findActiveSession: jest.fn().mockResolvedValue(null),
      assertEnvMatch: jest.fn(),
    };
    const guard = new SessionGuard(sessions as never, {} as never);
    await expect(
      guard.canActivate(contextFor({ headers: {}, cookies: {} })),
    ).rejects.toMatchObject({ status: 401 });
    const request: Record<string, unknown> = {
      headers: {},
      cookies: { [IDENTITY_COOKIE_NAME]: 'token' },
    };
    await expect(guard.canActivate(contextFor(request))).rejects.toMatchObject({
      status: 401,
    });
    const user = { id: 'session-user' };
    sessions.findActiveSession.mockResolvedValue({ user });
    expect(await guard.canActivate(contextFor(request))).toBe(true);
    expect(request.user).toBe(user);
  });
});
