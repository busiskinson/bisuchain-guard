'use strict';

// Builds the API from its dependencies, so tests can supply their own.
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { rateLimit: limiter } = require('express-rate-limit');
const { authenticate } = require('./middleware/auth');
const { errorHandler, HttpError } = require('./lib/errors');
const { createRegistrar } = require('./services/registration');

function createApp({ db, auth, storage, chain = null, corsOrigins, trustProxy = 0, rateLimit = true }) {
  const app = express();
  const registrar = createRegistrar({ db, chain });
  app.locals.registrar = registrar;
  app.set('trust proxy', trustProxy);
  app.use(helmet());
  app.use(cors({ origin: corsOrigins, methods: ['GET', 'POST', 'PUT', 'PATCH'] }));

  const limit = (max, minutes) => (rateLimit
    ? limiter({
      windowMs: minutes * 60000, limit: max, standardHeaders: 'draft-8', legacyHeaders: false,
      message: { error: 'Too many requests. Wait a minute and try again.' },
    })
    : (req, res, next) => next());
  // Stricter limit for actions that create or check records and accounts.
  const sensitive = limit(30, 1);

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  const api = express.Router();
  api.use(limit(600, 15));
  api.use(authenticate({ auth, db }));
  api.use(express.json({ limit: '20kb' }));
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.get('/me', (req, res) => res.json(req.user));
  api.use('/incidents', require('./routes/incidents')({ db, storage, chain, registrar, sensitive }));
  api.use(require('./routes/insights')({ db, storage, chain, sensitive }));
  api.use(require('./routes/admin')({ db, auth, sensitive }));
  app.use('/api', api);

  app.use(() => { throw new HttpError(404, 'Not found.'); });
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
