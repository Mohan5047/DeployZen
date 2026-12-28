import http from 'http';
import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/database';
import { logger } from '../utils/logger';

/**
 * Reverse proxy middleware routing `/apps/:slug` and `/apps/:slug/*`
 * to the active healthy container's internal hostPort without exposing raw ports.
 */
export async function reverseProxyHandler(req: Request, res: Response, _next: NextFunction) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!slug) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application slug missing' } });
  }

  // Locate most recent deployment for this slug (supports project slug or deployment ID prefix)
  const deployment = await prisma.deployment.findFirst({
    where: {
      OR: [
        { project: { slug } },
        { id: slug },
      ],
      container: { isNot: null },
    },
    orderBy: { createdAt: 'desc' },
    include: {
      project: { select: { name: true, slug: true } },
      container: true,
    },
  });

  if (!deployment || !deployment.container) {
    return res.status(404).json({
      error: {
        code: 'DEPLOYMENT_NOT_FOUND',
        message: `No deployed container found for "${slug}".`,
      },
    });
  }

  const container = deployment.container;
  if (container.status !== 'Running') {
    return res.status(503).json({
      error: {
        code: 'DEPLOYMENT_STOPPED',
        message: `Deployment "${deployment.project.name}" is currently ${container.status.toLowerCase()}. Start the container to resume traffic.`,
      },
    });
  }

  // Strip /apps/:slug prefix cleanly
  const prefix = `/apps/${req.params.slug}`;
  const rawSuffix = req.originalUrl.slice(prefix.length) || '/';
  const targetPath = rawSuffix.startsWith('/') ? rawSuffix : `/${rawSuffix}`;

  const headers: Record<string, string | string[] | undefined> = {
    ...req.headers,
    host: `127.0.0.1:${container.hostPort}`,
    'x-forwarded-for': req.ip,
    'x-forwarded-proto': req.protocol,
    'x-deployzen-app': deployment.project.slug,
    'x-deployzen-deployment': deployment.id,
  };
  delete headers['content-length'];

  const proxyReq = http.request(
    {
      host: '127.0.0.1',
      port: container.hostPort,
      path: targetPath,
      method: req.method,
      headers,
      timeout: 15_000,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy();
    if (!res.headersSent) {
      res.status(504).json({
        error: {
          code: 'GATEWAY_TIMEOUT',
          message: 'Upstream container timed out responding.',
        },
      });
    }
  });

  proxyReq.on('error', (err) => {
    logger.warn('Reverse proxy upstream error', {
      slug,
      port: container.hostPort,
      reason: err.message,
    });
    if (!res.headersSent) {
      res.status(502).json({
        error: {
          code: 'BAD_GATEWAY',
          message: `Application container for "${slug}" is unreachable.`,
        },
      });
    }
  });

  if (req.method !== 'GET' && req.method !== 'HEAD' && req.body && Object.keys(req.body).length > 0) {
    const serialized = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    proxyReq.setHeader('Content-Length', Buffer.byteLength(serialized));
    proxyReq.write(serialized);
    proxyReq.end();
  } else {
    proxyReq.end();
  }
}
