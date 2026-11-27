import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import connectDB from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import aboutRoutes from './routes/aboutRoutes.js';
import couponRoutes from './routes/couponRoutes.js';
import Product from './models/Product.js';
import User from './models/User.js';
import { createProductImage, seedProducts } from './seedData.js';
import { startKeepAlive, getKeepAliveStats } from './services/keepAlive.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 7854);
const uploadsPath = path.resolve(__dirname, '../uploads');

if (!process.env.JWT_SECRET) {
  console.warn('⚠️ JWT_SECRET not found in environment, using fallback secret key.');
  process.env.JWT_SECRET = 'farmfusion-default-secret-key-render-fallback';
}

const parseOrigins = (raw) => {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      try {
        const withProtocol = item.startsWith('http') ? item : `https://${item}`;
        return new URL(withProtocol).origin;
      } catch {
        return item.replace(/\/+$/, '');
      }
    });
};

const configuredOrigins = parseOrigins(process.env.FRONTEND_URL);
const defaultLocalOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:3000',
];
const allowedOrigins = new Set([...configuredOrigins, ...defaultLocalOrigins]);

const isOriginAllowed = (origin) => {
  if (!origin) return true; // Server-to-server, health check, curl
  if (allowedOrigins.has(origin)) return true;

  try {
    const { hostname } = new URL(origin);
    if (hostname.endsWith('.onrender.com') || hostname.endsWith('.vercel.app')) return true;
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  } catch {
    // Ignore invalid origin format
  }

  return false;
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(uploadsPath));

app.get(['/api/health', '/healthz', '/api/ping'], async (req, res) => {
  try {
    await ensureInitialized();
  } catch {
    // Health check still reports current database state cleanly
  }
  const dbState = mongoose.connection.readyState;
  const dbStatusMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  res.status(200).json({
    status: 'ok',
    message: 'FarmFusion API is live and active',
    database: dbStatusMap[dbState] || 'unknown',
    uptime: `${Math.floor(process.uptime())}s`,
    timestamp: new Date().toISOString(),
    keepAlive: process.env.VERCEL ? { enabled: false, reason: 'serverless' } : getKeepAliveStats(),
  });
});

app.use('/api', async (req, res, next) => {
  try {
    await ensureInitialized();
    next();
  } catch (error) {
    res.status(503).json({ message: 'Database connection unavailable', error: error.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/about', aboutRoutes);
app.use('/api/coupons', couponRoutes);

const candidateFrontendPaths = [
  path.resolve(__dirname, '../../frontend/dist'),
  path.resolve(__dirname, '../public'),
  path.resolve(__dirname, '../dist'),
  path.resolve(process.cwd(), 'frontend/dist'),
  path.resolve(process.cwd(), '../frontend/dist'),
  path.resolve(process.cwd(), 'dist'),
];

const frontendDistPath = process.env.VERCEL
  ? null
  : candidateFrontendPaths.find((p) => fs.existsSync(path.join(p, 'index.html')));

if (frontendDistPath) {
  console.log(`Serving frontend static files from: ${frontendDistPath}`);
  app.use(express.static(frontendDistPath));

  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.json({
      status: 'ok',
      name: 'FarmFusion API',
      message: 'FarmFusion Backend API is running successfully. Frontend build not detected.',
      healthCheck: '/api/health',
      frontendUrl: process.env.FRONTEND_URL || 'https://farmfusion-web.onrender.com',
      timestamp: new Date().toISOString(),
    });
  });
}

const ensureDefaultData = async () => {
  try {
    const productCount = await Product.estimatedDocumentCount();
    if (productCount === 0) {
      console.log('Seeding initial products into MongoDB...');
      await Product.insertMany(seedProducts);
      console.log(`✓ Seeded ${seedProducts.length} default products`);
    }

    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@farmfusion.com').toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || 'admin%4545';
    const bcrypt = (await import('bcryptjs')).default;
    const existingAdmin = await User.findOne({ email: adminEmail });

    if (!existingAdmin) {
      await User.create({
        name: 'FarmFusion Admin',
        email: adminEmail,
        password: await bcrypt.hash(adminPassword, 10),
        role: 'admin',
        isActive: true,
      });
      console.log(`Default admin user created (${adminEmail})`);
    } else if (process.env.ADMIN_PASSWORD) {
      const matches = await bcrypt.compare(adminPassword, existingAdmin.password);
      if (!matches) {
        existingAdmin.password = await bcrypt.hash(adminPassword, 10);
        existingAdmin.role = 'admin';
        existingAdmin.isActive = true;
        await existingAdmin.save();
        console.log(`Admin password synchronized with ADMIN_PASSWORD for ${adminEmail}`);
      }
    }
  } catch (seedError) {
    console.warn('Non-fatal seed warning:', seedError.message);
  }
};

let initPromise = null;
let defaultDataSeeded = false;

const ensureInitialized = async () => {
  if (mongoose.connection.readyState === 1 && defaultDataSeeded) {
    return;
  }
  if (!initPromise) {
    initPromise = (async () => {
      await connectDB();
      if (!defaultDataSeeded) {
        await ensureDefaultData();
        defaultDataSeeded = true;
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
};

const startServer = () => {
  const productionMode = process.env.NODE_ENV === 'production';
  console.log(`FarmFusion mode: ${productionMode ? 'production' : 'development'}`);

  // 1. Immediately start listening on the port so Render health checks and port scans pass instantly
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`✓ FarmFusion server listening on http://0.0.0.0:${PORT}`);
    console.log(`✓ Healthcheck endpoint ready at http://0.0.0.0:${PORT}/api/health`);
    startKeepAlive();
  });

  // 2. Connect to MongoDB in background with robust auto-retry loop (prevents startup crash)
  const initDatabase = async (attempt = 1) => {
    try {
      console.log(`[Database] Connecting to MongoDB (attempt ${attempt})...`);
      await ensureInitialized();
      console.log('✓ [Database] Connected successfully');
    } catch (error) {
      console.warn(`⚠️ [Database] Connection attempt ${attempt} failed: ${error.message}`);
      const retryDelay = Math.min(attempt * 2000, 10000); // 2s, 4s, 6s... up to 10s
      console.log(`[Database] Retrying in ${retryDelay / 1000} seconds...`);
      setTimeout(() => initDatabase(attempt + 1), retryDelay);
    }
  };

  initDatabase();
};

// Global safety net to prevent unhandled rejections from crashing the process
process.on('unhandledRejection', (reason) => {
  console.warn('⚠️ [Process] Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('❌ [Process] Uncaught Exception:', error);
});

if (!process.env.VERCEL) {
  startServer();
}

export default app;
