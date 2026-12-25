import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { runSeed } from './src/db/seed.ts';
import { requireAuth, requirePermission, type AuthRequest } from './src/middleware/auth.ts';
import dashboardRoutes from './src/server/routes/dashboard.ts';
import mastersRoutes from './src/server/routes/masters.ts';
import complaintsRoutes from './src/server/routes/complaints.ts';
import peopleRoutes from './src/server/routes/people.ts';
import financeRoutes from './src/server/routes/finance.ts';
import extensionsRoutes from './src/server/routes/extensions.ts';
import docsRoutes from './src/server/routes/docs.ts';
import geoRoutes from './src/server/routes/geo.ts';
import razorpayRoutes from './src/server/routes/razorpay.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Security headers suitable for iframe preview
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const defaultAllowedOrigins = ['https://jay-jalaram-ac-services.vercel.app'];
  const allowedRaw = process.env['CORS_ALLOWED_ORIGINS'] || '';
  const origin = req.headers.origin;
  if (origin) {
    const envAllowed = allowedRaw
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    const allowed = new Set([...defaultAllowedOrigins, ...envAllowed]);
    if (allowed.has(origin.replace(/\/+$/, ''))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Demo-Portal');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
  }
  next();
});

// Lazy one-time database seed guard (no eager startup probe)
let seedPromise: Promise<void> | null = null;
async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed()
      .then(() => undefined)
      .catch((err) => {
        console.error('Lazy seed error:', err);
        seedPromise = null;
      });
  }
  await seedPromise;
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'AeroCool AC Repairing ERP API', timestamp: new Date().toISOString() });
});

// Swagger Interactive Explorer (/api/docs) & OpenAPI 3.0.3 JSON (/api/openapi.json)
app.use('/api', docsRoutes);

// Ensure database is initialized on first API access to catalog or session
app.use('/api/public/catalog', async (_req, _res, next) => {
  await ensureSeeded();
  next();
});

app.use('/api/me', async (_req, _res, next) => {
  await ensureSeeded();
  next();
});

// Current authenticated user profile & permissions
app.get('/api/me', requireAuth, (req: AuthRequest, res) => {
  const u = req.appUser!;
  res.json({
    user: {
      id: u.id,
      uid: u.uid,
      email: u.email,
      fullName: u.fullName,
      mobile: u.mobile,
      avatarUrl: u.avatarUrl,
      roleId: u.roleId,
      roleCode: u.roleCode,
      roleName: u.roleName,
      customerId: u.customerId,
      technicianId: u.technicianId,
      permissions: Array.from(u.permissions),
    },
  });
});

// Manual idempotent seed trigger for admins
app.post('/api/admin/seed', requireAuth, requirePermission('SETTINGS', 'EDIT'), async (_req, res) => {
  try {
    const result = await runSeed();
    res.json(result);
  } catch (err) {
    console.error('Seed error:', err);
    res.status(500).json({ error: 'Database initialization failed.' });
  }
});

// Mount API routes
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', dashboardRoutes);
app.use('/api', mastersRoutes);
app.use('/api/complaints', complaintsRoutes);
app.use('/api', peopleRoutes);
app.use('/api', financeRoutes);
app.use('/api', extensionsRoutes);
app.use('/api/geo', geoRoutes);
app.use('/api', razorpayRoutes);

// 404 handler for unknown API routes
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AeroCool ERP Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
