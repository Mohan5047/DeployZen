import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { apiRateLimiter } from './middleware/rateLimit.middleware';
import apiRoutes from './routes/index.routes';
import { reverseProxyHandler } from './services/proxy.service';
import { logger } from './utils/logger';

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
    }
  }
}

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  // Security headers
  app.use(helmet());

  // Strict CORS configuration
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true); // allow curl/Postman/server-to-server
        if (env.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS policy blocked origin: ${origin}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // Body & cookie parsing with rawBody capture for GitHub HMAC-SHA256 webhook verification
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  // Lightweight safe request logger (never logs bodies/headers/secrets)
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path === '/api/health') return;
      logger.info(`${req.method} ${req.path} -> ${res.statusCode} (${Date.now() - start}ms)`);
    });
    next();
  });

  // Rate limit all API endpoints
  app.use('/api', apiRateLimiter, apiRoutes);

  // Reverse proxy routing to deployed application containers (never expose raw host ports)
  app.use('/apps/:slug', reverseProxyHandler);

  // 404 & global error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
