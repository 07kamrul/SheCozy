import express, { type Response, type Router } from 'express';
import { basename, extname, join } from 'node:path';

/**
 * Hash of window.print(), the only inline script. It is on the invoice and the parcel label, which open as
 * blob: pages and follow this policy. Angular writes component styles into the page, so inline styles are allowed.
 */
const PRINT_SCRIPT = "'sha256-MguIPR6qNR8D3B+eAlK+bIRTZe8t3wkOY4B/56Me9FU='";

/** Sent with every answer under /admin, errors included. */
export const ADMIN_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    `script-src 'self' ${PRINT_SCRIPT}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Robots-Tag': 'noindex, nofollow',
} as const;

const KEEP_FOREVER = 'public, max-age=31536000, immutable';
const ALWAYS_CHECK = 'no-cache';
/** The build puts a hash of the content in these names, e.g. main-ABCD1234.js. */
const HASHED_NAME = /-[A-Z0-9]{8}\.(js|css)$/;

function setCaching(res: Response, file: string): void {
  res.setHeader('Cache-Control', HASHED_NAME.test(basename(file)) ? KEEP_FOREVER : ALWAYS_CHECK);
}

/** Serves the separately built staff app from `folder`. None of its code is part of the shop's bundles. */
export function adminSite(folder: string): Router {
  const router = express.Router();
  router.use((_req, res, next) => {
    res.set(ADMIN_HEADERS);
    next();
  });
  router.use(
    express.static(folder, {
      index: false,
      redirect: false,
      cacheControl: false,
      setHeaders: setCaching,
    }),
  );
  router.use((req, res, next) => {
    if (extname(req.path)) {
      res.status(404).end(); // a missing file, for example from an older version
      return;
    }
    res.set('Cache-Control', ALWAYS_CHECK);
    res.sendFile(join(folder, 'index.html'), { cacheControl: false }, (err) => {
      if (err) next(err);
    });
  });
  return router;
}
