import express from 'express';
import cors from 'cors';
import { config } from './config';
import { ensureDatabaseReady } from './bootstrapDb';
import { resolvedDatabaseUrl } from './db';
import { rateLimit, securityHeaders } from './middleware/security';
import { globalErrorHandler, wrapRouterAsync } from './middleware/errorHandler';
import authRouter from './routes/auth';
import organizationRouter from './routes/organization';
import supplierRouter from './routes/suppliers';
import poRouter from './routes/purchaseOrders';
import invoiceRouter from './routes/invoices';
import dashboardRouter from './routes/dashboard';
import aiRouter from './routes/ai';
import webhookRouter from './routes/webhooks';

const app = express();

app.disable('x-powered-by');
app.use(securityHeaders);
app.use(
  cors({
    origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((o) => o.trim()),
  })
);
app.use(
  express.json({
    limit: '15mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);

// Ensure SQLite schema & optional demo seed are initialized before handling API routes
app.use('/api', async (_req, res, next) => {
  try {
    await ensureDatabaseReady();
    next();
  } catch (err: any) {
    console.error('[Database Bootstrap Error]:', err.message);
    res.status(500).json({ message: 'Database initialization failed.' });
  }
});

const authLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  message: 'Too many authentication attempts. Please wait a minute and try again.',
});

// Routes (wrapped for Express 4 async rejection safety)
app.use('/api/auth', authLimiter, wrapRouterAsync(authRouter));
app.use('/api/organization', wrapRouterAsync(organizationRouter));
app.use('/api/suppliers', wrapRouterAsync(supplierRouter));
app.use('/api/purchase-orders', wrapRouterAsync(poRouter));
app.use('/api/invoices', wrapRouterAsync(invoiceRouter));
app.use('/api/dashboard', wrapRouterAsync(dashboardRouter));
app.use('/api/ai', wrapRouterAsync(aiRouter));
app.use('/api/webhooks', wrapRouterAsync(webhookRouter));

// Health & public runtime capability check (no secrets exposed)
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'OpenPayables Core AP Automation API',
    database: resolvedDatabaseUrl.startsWith('file:') ? 'SQLite' : 'PostgreSQL',
    demoMode: config.isDemoMode || (!config.isProduction && process.env.DEMO_MODE !== 'false'),
    ephemeralDemo: config.isEphemeralPublicDemo,
    timestamp: new Date().toISOString(),
  });
});

// JSON 404 for unknown API endpoints
app.use('/api/*', (_req, res) => {
  res.status(404).json({ message: 'API endpoint not found.' });
});

// Global error boundary (no HTML stack traces leaked)
app.use(globalErrorHandler);

export default app;
