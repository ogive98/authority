import './load-env';
import { ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { ApiI18nExceptionFilter } from './common/api-i18n.filter';
import {
  docSealOverrideFromRequest,
  runWithDocSealOverride,
} from './doc-seal/doc-seal-request.context';
import { startThunderTracing } from './thunder-core/observability/tracing-bootstrap';

async function bootstrap() {
  startThunderTracing();

  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableShutdownHooks();
  // En-têtes de durcissement HTTP. CSP désactivée (API JSON, pas de rendu) et
  // CORP cross-origin pour laisser les portails télécharger documents/PDF.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());
  // Visibilité de scellement choisie pour cette génération de PDF
  // (`?seal=PUBLIC|AUTHENTICATED`), lue par SealedPdfService via contexte.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    runWithDocSealOverride(docSealOverrideFromRequest(req), next);
  });
  // Origines autorisées en cross-origin : localhost/127.0.0.1 toujours, plus
  // la liste AUTHORITY_CORS_ORIGINS (séparée par des virgules) — ex. hébergeur
  // statique des portails PWA et/ou domaine du tunnel Cloudflare.
  const extraOrigins = (process.env.AUTHORITY_CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => o.length > 0);
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = origin.replace(/\/+$/, '');
      const ok =
        /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(normalized) ||
        extraOrigins.includes(normalized);
      callback(null, ok);
    },
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Authority-Company-Id',
      'X-Authority-Locale',
      'X-Authority-Site-Id',
      'X-Correlation-Id',
      'X-Authority-Key-Id',
      'X-Authority-Timestamp',
      'X-Authority-Nonce',
      'X-Authority-Signature',
    ],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(
    new ApiI18nExceptionFilter(app.get(HttpAdapterHost).httpAdapter),
  );

  const port = Number(process.env.API_PORT ?? 3001);
  // Poste packagé : boucle locale (AUTHORITY_API_HOST=127.0.0.1). Sans
  // variable, on conserve le comportement historique (toutes interfaces).
  const host = process.env.AUTHORITY_API_HOST?.trim() || undefined;

  try {
    if (host) {
      await app.listen(port, host);
    } else {
      await app.listen(port);
    }
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 'EADDRINUSE'
    ) {
      throw new Error(
        `Port ${port} déjà utilisé. Arrêtez l'autre instance (npm run stop:api) ou changez API_PORT dans .env.`,
        { cause: error },
      );
    }
    throw error;
  }
}

void bootstrap();
