import type { Request, Response, NextFunction } from 'express';

const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'secret',
  'studentname',
  'fathername',
  'mothername',
  'guardianname',
  'fathermobile',
  'mothermobile',
  'guardianmobile',
  'emergencycontact',
  'dateofbirth',
  'addressline1',
  'addressline2',
  'pincode',
  'imagebase64',
  'dataurl',
]);

export function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> {
  if (!meta) return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      clean[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = sanitizeMeta(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export const logger = {
  info(event: string, meta?: Record<string, unknown>) {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'info',
        event,
        ...sanitizeMeta(meta),
      })
    );
  },
  warn(event: string, meta?: Record<string, unknown>) {
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'warn',
        event,
        ...sanitizeMeta(meta),
      })
    );
  },
  error(event: string, err: unknown, meta?: Record<string, unknown>) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        event,
        error: message,
        ...sanitizeMeta(meta),
      })
    );
  },
};

export function requestLoggerMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith('/api/')) {
    return next();
  }
  const start = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const authUser = (req as Request & { authUser?: { id: string; role: string } }).authUser;
    logger.info('http_request', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs,
      userId: authUser?.id || null,
      role: authUser?.role || null,
    });
  });
  next();
}
