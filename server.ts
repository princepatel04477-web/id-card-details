/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { initDatabaseSchema } from './server/db';
import { seedDevelopmentData } from './server/seed';
import { attachAuthMiddleware } from './server/auth';
import { logger, requestLoggerMiddleware } from './server/logger';
import { supabaseAdmin } from './server/storage';
import { authRouter } from './server/routes/auth';
import { photosRouter } from './server/routes/photos';
import { studentsRouter } from './server/routes/students';
import { submissionsRouter } from './server/routes/submissions';
import { adminRouter } from './server/routes/admin';
import { printRouter } from './server/routes/print';
import { notificationsRouter } from './server/routes/notifications';
import { templatesRouter } from './server/routes/templates';
import { geminiRouter } from './server/routes/gemini';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  initDatabaseSchema();
  if (process.env.NODE_ENV !== 'test') {
    seedDevelopmentData();
  }

  const app = express();
  app.use(express.json({ limit: '20mb' }));
  app.use(express.urlencoded({ extended: true, limit: '20mb' }));

  app.use(attachAuthMiddleware);
  app.use(requestLoggerMiddleware);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      storage: supabaseAdmin ? 'supabase' : 'local-sqlite-private-disk',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/photos', photosRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/submissions', submissionsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/print', printRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/templates', templatesRouter);
  app.use('/api/gemini', geminiRouter);

  // Centralized error handler (never leaks stack traces or PII)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    logger.error('unhandled_api_error', err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'An internal server error occurred.' });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = parseInt(process.env.PORT || '3000', 10);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, port, host: '0.0.0.0' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist/index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    logger.info('server_started', { port, env: process.env.NODE_ENV || 'development' });
  });
}

const isMainModule =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMainModule && process.env.NODE_ENV !== 'test') {
  startServer();
}
