import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { PreferencesService } from '../app/preferencesService.js';
import { minutesToHhmm } from '../domain/quietHours.js';
import { log } from '../app/logger.js';
import { evaluateSchema, updatePreferencesSchema } from './validation.js';

// HTTP boundary: validate, call the service, shape the response. `service` is
// injectable so the API tests can run against a real or a fake one.
export function createServer(service = new PreferencesService()): Express {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.get('/users/:id/preferences', asyncHandler(async (req, res) => {
    const view = await service.getPreferences(pathUserId(req));
    res.json(serializeView(view));
  }));

  app.post('/users/:id/preferences', asyncHandler(async (req, res) => {
    const body = updatePreferencesSchema.parse(req.body);
    const view = await service.updatePreferences(pathUserId(req), body);
    res.json(serializeView(view));
  }));

  app.post('/evaluate', asyncHandler(async (req, res) => {
    const { userId, ...input } = evaluateSchema.parse(req.body);
    const result = await service.evaluate(userId, input);
    res.json(result);
  }));

  app.use(errorHandler);
  return app;
}

function serializeView(view: Awaited<ReturnType<PreferencesService['getPreferences']>>) {
  return {
    userId: view.userId,
    preferences: view.preferences,
    quietHours: view.quietHours
      ? {
          start: minutesToHhmm(view.quietHours.startMinute),
          end: minutesToHhmm(view.quietHours.endMinute),
          timezone: view.quietHours.timezone,
        }
      : null,
  };
}

// `req.params` is a string dictionary; under noUncheckedIndexedAccess the index
// is `string | undefined`. For a matched `:id` route it's always present.
function pathUserId(req: Request): string {
  const id = req.params.id;
  if (id === undefined) throw new Error('missing :id route param');
  return id;
}

// Express 4 doesn't await handlers, so route async errors into its error pipe.
function asyncHandler(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);
}

function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'validation_error', details: err.issues });
    return;
  }
  log.error('request.failed', { message: err instanceof Error ? err.message : String(err) });
  res.status(500).json({ error: 'internal_error' });
}
