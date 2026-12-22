import type { NextFunction, Request, Response } from "express";
import { rateLimit } from "express-rate-limit";
import type { AiEnvelope } from "./types";

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  // Deliberately no frame-ancestors / X-Frame-Options: AI Studio iframes the app.
  next();
}

/** One line per /api request: method, path, status, duration. No bodies. */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  res.on("finish", () => {
    const path = req.originalUrl.split("?")[0];
    console.log(`${req.method} ${path} ${res.statusCode} ${Date.now() - start}ms`);
  });
  next();
}

/**
 * How many proxies stand between the visitor and this process, for `req.ip`.
 *
 * Render puts two in front (Cloudflare, then its own load balancer). Trusting
 * only one makes `req.ip` a Cloudflare edge address: strangers share a rate
 * limit, and one visitor is spread over several. Render sets RENDER=true.
 */
export function trustProxyHops(env: NodeJS.ProcessEnv): number {
  const configured = Number(env.TRUST_PROXY_HOPS || NaN);
  if (Number.isInteger(configured) && configured >= 0) return configured;
  return env.RENDER ? 2 : 1;
}

/** Bodies express.json() refused (malformed, too large) answer in the envelope, not as HTML. */
export function bodyErrorHandler(
  err: Error & { status?: number },
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (err.status === undefined || err.status < 400 || err.status >= 500) {
    next(err);
    return;
  }
  const body: AiEnvelope<never> = {
    status: "error",
    message: err.status === 413 ? "Request body is too large" : "Request body is not valid JSON",
  };
  res.status(err.status).json(body);
}

/** Registered after all API routes: unknown /api/* paths get JSON, not the SPA. */
export function apiNotFound(_req: Request, res: Response): void {
  res.status(404).json({ status: "error", message: "Unknown API route" });
}

// ---------------------------------------------------------------------------
// Rate limiting — all limits are per IP (trust proxy is set in index.ts)
// ---------------------------------------------------------------------------

function rateLimited(_req: Request, res: Response): void {
  const body: AiEnvelope<never> = {
    status: "error",
    message: "Too many requests — slow down and try again shortly",
  };
  res.status(429).json(body);
}

/** All /api/* routes: 60 req/min/IP. */
export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimited,
});

/** AI routes: additionally 15 req/min/IP. */
export const aiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimited,
});

/** /api/cache-export (a multi-megabyte dump meant to be read a few times a
 * day, not per visitor): 10 req/min/IP. */
export const cacheExportLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimited,
});

/** /api/vibe-flag: honest use is a couple of clicks, ever. 10 req/10min/IP. */
export const flagLimiter = rateLimit({
  windowMs: 600_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimited,
});

/** /api/recommendations (the Gemini fan-out route): 5 req/10min/IP. */
export const recommendationsLimiter = rateLimit({
  windowMs: 600_000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimited,
});
