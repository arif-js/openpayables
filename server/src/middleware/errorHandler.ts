import { Request, Response, NextFunction, Router } from 'express';

/**
 * Wraps all route handlers on an Express 4 Router so rejected async Promises
 * forward cleanly to Express error middleware instead of triggering unhandled rejections.
 */
export function wrapRouterAsync(router: Router): Router {
  for (const layer of (router as any).stack || []) {
    if (layer.route && Array.isArray(layer.route.stack)) {
      for (const routeLayer of layer.route.stack) {
        const original = routeLayer.handle;
        if (typeof original === 'function' && original.length <= 3 && !original.__wrapped) {
          const wrapped = function (req: Request, res: Response, next: NextFunction) {
            try {
              const maybePromise = original(req, res, next);
              if (maybePromise && typeof maybePromise.catch === 'function') {
                maybePromise.catch(next);
              }
            } catch (err) {
              next(err);
            }
          };
          (wrapped as any).__wrapped = true;
          routeLayer.handle = wrapped;
        }
      }
    }
  }
  return router;
}

/**
 * Global JSON error boundary — prevents Express 4 from leaking HTML stack traces
 * or local filesystem paths in error responses.
 */
export function globalErrorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (res.headersSent) {
    return;
  }

  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err)) {
    res.status(400).json({ message: 'Malformed JSON request body.' });
    return;
  }

  if (err?.type === 'entity.too.large') {
    res.status(413).json({ message: 'Request payload exceeds maximum allowed size.' });
    return;
  }

  if (err?.code === 'P2002') {
    res.status(422).json({
      message: 'A record with this unique identifier already exists.',
    });
    return;
  }

  if (err?.code === 'P2003' || err?.code === 'P2025') {
    res.status(422).json({
      message: 'Referenced record was not found or is invalid.',
    });
    return;
  }

  console.error('[API Error]:', err?.message || 'Unknown error');
  res.status(500).json({
    message: 'An unexpected server error occurred.',
  });
}
