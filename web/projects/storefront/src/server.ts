import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { join } from 'node:path';

import { adminSite } from './admin-site';
import { PageVisitor } from './app/core/interceptors';
import { fetchSeoDocument } from './seo-proxy';
import { trustedProxies } from './trusted-proxies';

const browserDistFolder = join(import.meta.dirname, '../browser');
const adminDistFolder = join(import.meta.dirname, '../../admin/browser');

const app = express();
app.set('trust proxy', trustedProxies(process.env['SC_TRUSTED_PROXIES']));
/**
 * Hosts Angular SSR accepts (SSRF protection). Loopback is always allowed so container
 * healthchecks work; add public domains via SC_ALLOWED_HOSTS (comma-separated).
 */
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1'];
const DEFAULT_ALLOWED_HOSTS = ['shecozybd.com', 'www.shecozybd.com', '*.shecozybd.com'];
const envAllowedHosts = (process.env['SC_ALLOWED_HOSTS'] ?? '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean);
const allowedHosts = Array.from(
  new Set([
    ...LOOPBACK_HOSTS,
    ...(envAllowedHosts.length > 0 ? envAllowedHosts : DEFAULT_ALLOWED_HOSTS),
  ]),
);
const trustProxyHeaders = process.env['SC_TRUST_PROXY_HEADERS'] !== 'false';
const angularApp = new AngularNodeAppEngine({ allowedHosts, trustProxyHeaders });

/**
 * Forward /api and /media to the FastAPI backend (SC_API_ORIGIN, e.g. http://api:8000),
 * so the browser talks to a single origin and the HttpOnly refresh cookie stays first-party.
 */
const apiOrigin = new URL(process.env['SC_API_ORIGIN'] || 'http://localhost:8000');
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host']);
const STRIP_UPSTREAM_HEADERS = new Set([
  ...HOP_BY_HOP,
  'x-forwarded-host',
  'x-forwarded-port',
  'x-forwarded-server',
  'cdn-loop',
]);

app.use(['/api', '/media'], (req, res) => {
  const headers: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (value !== undefined && !STRIP_UPSTREAM_HEADERS.has(lower) && !lower.startsWith('cf-')) {
      headers[key] = value;
    }
  }
  headers['host'] = apiOrigin.host;
  headers['x-forwarded-for'] = req.ip ?? '';
  headers['x-forwarded-proto'] = req.protocol;
  const requestFn = apiOrigin.protocol === 'https:' ? httpsRequest : httpRequest;
  const upstream = requestFn(
    {
      protocol: apiOrigin.protocol,
      hostname: apiOrigin.hostname,
      port: apiOrigin.port || (apiOrigin.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: req.originalUrl,
      headers,
    },
    (upRes) => {
      res.status(upRes.statusCode ?? 502);
      for (const [key, value] of Object.entries(upRes.headers)) {
        if (value !== undefined && !HOP_BY_HOP.has(key.toLowerCase())) res.setHeader(key, value);
      }
      upRes.pipe(res);
    },
  );
  upstream.on('error', (err) => {
    console.error(`[proxy] ${req.method} ${req.originalUrl} -> ${apiOrigin.origin} failed:`, err.message);
    if (!res.headersSent) {
      res
        .status(502)
        .json({
          success: false,
          data: null,
          error: { code: 'BAD_GATEWAY', message: 'Service temporarily unavailable' },
        });
    } else {
      res.end();
    }
  });
  req.pipe(upstream);
});

/** /sitemap.xml and /robots.txt come from the API (public site URL is configured there). */
app.get(['/sitemap.xml', '/robots.txt'], async (req, res) => {
  const doc = await fetchSeoDocument(apiOrigin, req.path);
  if (!doc) {
    res.status(404).end();
    return;
  }
  res
    .status(doc.status)
    .set({ 'Content-Type': doc.contentType, 'Cache-Control': doc.cacheControl })
    .send(doc.body);
});

/** The staff dashboard is an app of its own (ng build admin) on the shop's address. */
app.use('/admin', adminSite(adminDistFolder));

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  const visitor: PageVisitor = { ip: req.ip ?? '' };
  angularApp
    .handle(req, visitor)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 8080.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = Number(process.env['PORT'] || 8080);
  app.listen(port, '0.0.0.0', (error) => {
    if (error) {
      throw error;
    }

    console.log(
      `Node Express server listening on http://0.0.0.0:${port} (API: ${apiOrigin.origin})`,
    );
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
