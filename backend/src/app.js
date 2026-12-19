import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { accounts } from './accounts.js';
import { HttpError } from './http.js';
import { taskRoutes } from './tasks.js';

const staticDirectory = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));

export function createApp(database, { secureCookies = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({
    strictTransportSecurity: secureCookies ? undefined : false,
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: secureCookies ? [] : null } },
  }));
  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Daymark-Request') !== '1') {
      throw new HttpError(403, 'Request not allowed.');
    }
    next();
  });
  api.use(express.json({ limit: '16kb' }), cookieParser());
  const { router, authenticate } = accounts(database, secureCookies);
  api.use(router);
  api.use('/tasks', taskRoutes(database, authenticate));
  api.use((_req, _res) => { throw new HttpError(404, 'Endpoint not found.'); });
  app.use('/api', api);
  app.use(express.static(staticDirectory));

  app.use((error, _req, res, _next) => {
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    if (error.code === 11000 && error.keyPattern?.email) {
      return res.status(409).json({ error: 'That email is already registered.' });
    }
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON request.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    console.error('Unhandled request error:', error.name, error.code || '');
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}
