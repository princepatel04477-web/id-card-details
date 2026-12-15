import { Hono } from 'hono';
import { attachAuthMiddleware } from './_lib/auth';
import { ensureSeeded } from './_lib/seed';
import type { AppEnv, Env } from './_lib/types';
import { adminRouter } from './_routes/admin';
import { authRouter } from './_routes/auth';
import { geminiRouter } from './_routes/gemini';
import { notificationsRouter } from './_routes/notifications';
import { photosRouter } from './_routes/photos';
import { printRouter } from './_routes/print';
import { studentsRouter } from './_routes/students';
import { submissionsRouter } from './_routes/submissions';
import { templatesRouter } from './_routes/templates';

const app = new Hono<AppEnv>().basePath('/api');

app.use('*', async (c, next) => {
  const origin = new URL(c.req.url).origin;
  await ensureSeeded(c.env.DB, c.env.APP_URL || origin);
  await next();
});

app.use('*', attachAuthMiddleware);

app.get('/health', (c) => {
  return c.json({
    status: 'ok',
    storage: 'cloudflare-d1',
    timestamp: new Date().toISOString(),
  });
});

app.route('/auth', authRouter);
app.route('/photos', photosRouter);
app.route('/students', studentsRouter);
app.route('/submissions', submissionsRouter);
app.route('/admin', adminRouter);
app.route('/print', printRouter);
app.route('/notifications', notificationsRouter);
app.route('/templates', templatesRouter);
app.route('/gemini', geminiRouter);

app.onError((err, c) => {
  console.error('unhandled_api_error', err);
  return c.json({ error: 'An internal server error occurred.' }, 500);
});

export const onRequest = (context: {
  request: Request;
  env: Env;
  waitUntil: (p: Promise<unknown>) => void;
  passThroughOnException?: () => void;
  props?: unknown;
}) => {
  return app.fetch(context.request, context.env, context as Parameters<typeof app.fetch>[2]);
};
