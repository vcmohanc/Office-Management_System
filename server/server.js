import './config/env.js';        // MUST be first — loads .env before any other module
import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import employeeRoutes from './routes/employees.js';
import caseRoutes from './routes/cases.js';
import claimRoutes from './routes/claims.js';
import processingRoutes from './routes/processing.js';
import optionRoutes from './routes/options.js';
import b2bRoutes from './routes/b2b.js';
import expenseRoutes from './routes/expenses.js';
import regionRoutes from './routes/regions.js';
import uploadRoutes from './routes/upload.js';
import settlementRoutes from './routes/settlements.js';
import staffRoutes from './routes/staff.js';
import resignationRoutes from './routes/resignations.js';
import adminRoutes from './routes/admin.js';
import { verifyToken, verifyFileToken } from './middleware/auth.js';
import { sseHandler } from './events.js';
import fs from 'fs';
import { compressionMiddleware } from './middleware/compression.js';


import path from 'path';
import { fileURLToPath } from 'url';


import { rateLimit } from 'express-rate-limit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

// Trust reverse proxy (Nginx) for client IP detection
app.set('trust proxy', 1);

// Global API Rate Limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 1000,              // 1000 requests per 15 mins per IP
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' }
});

// Add Comprehensive Security Headers (CSP, Frameguard, Referrer-Policy)
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "blob:", "http:", "https:"],
      connectSrc: ["'self'", "http:", "https:"],
      fontSrc: ["'self'", "data:"],
      objectSrc: ["'none'"]
    }
  },
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

// Restrict CORS securely (disallow credentials with wildcard)
const envOrigins = process.env.CLIENT_URL 
  ? process.env.CLIENT_URL.split(',').map(o => o.trim()).filter(Boolean)
  : [];
const defaultDevOrigins = [
  'http://localhost',
  'http://localhost:80',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:5174',
  'http://127.0.0.1',
  'https://oms.vegecoop.net',
  'http://oms.vegecoop.net',
  'https://13.159.83.241',
  'http://13.159.83.241'
];
const allowedOrigins = Array.from(new Set([...envOrigins, ...defaultDevOrigins]));

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true
}));

app.use('/api', apiLimiter);
app.use(express.json());
app.use(compressionMiddleware);

// Serve robots.txt directly if backend receives the request
app.get('/robots.txt', (_req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(`# ==============================================================================
# robots.txt for https://oms.vegecoop.net/
# VegeCoop Office Management System (OMS)
# ==============================================================================

User-agent: *
Allow: /$
Allow: /favicon.png
Allow: /logo.png
Allow: /vegeicon.png
Allow: /assets/
Disallow: /login
Disallow: /dashboard
Disallow: /dashboard/
Disallow: /dashboard/*
Disallow: /payments
Disallow: /payments/
Disallow: /payments/*
Disallow: /api
Disallow: /api/
Disallow: /api/*
Disallow: /uploads
Disallow: /uploads/
Disallow: /uploads/*
Disallow: /*?*
Disallow: /*.json$
Crawl-delay: 10

User-agent: GPTBot
User-agent: ChatGPT-User
User-agent: CCBot
User-agent: ClaudeBot
User-agent: anthropic-ai
User-agent: Google-Extended
User-agent: Bytespider
User-agent: PerplexityBot
User-agent: Cohere-training
User-agent: FacebookBot
User-agent: Diffbot
User-agent: Omgilibot
User-agent: Applebot-Extended
User-agent: Timpibot
User-agent: Amazonbot
Disallow: /

Host: https://oms.vegecoop.net
`);
});

// Force UTF-8 charset and anti-indexing header on all API responses
app.use((_req, res, next) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  next();
});

// Authenticated file serving — replaces the public express.static for /uploads.
// Supports token via Authorization header OR ?token= query param so that
// browser <a href> and <img src> links (which can't set headers) still work.
app.get('/api/uploads/:filename', verifyFileToken, (req, res) => {
  const safeFile = path.basename(req.params.filename); // strip any path traversal
  const filePath = path.join(__dirname, 'uploads', safeFile);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  // Prevent token leakage via Referer and sandbox file rendering (SEC-HIGH-02, SEC-HIGH-03)
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");

  res.sendFile(filePath);
});

// Health check endpoint
app.get('/api/health', (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({ ok: dbReady, db: dbReady ? 'connected' : 'disconnected' });
});

// Public routes — no token required
app.use('/api/auth', authRoutes);

// Protected routes — valid JWT required for all routes below
app.use('/api/dashboard', verifyToken, dashboardRoutes);
app.use('/api/employees', verifyToken, employeeRoutes);
app.use('/api/staff', verifyToken, staffRoutes);
app.use('/api/cases', verifyToken, caseRoutes);
app.use('/api/claims', verifyToken, claimRoutes);
app.use('/api/processing', verifyToken, processingRoutes);
app.use('/api/options', verifyToken, optionRoutes);
app.use('/api/b2b', verifyToken, b2bRoutes);
app.use('/api/expenses', verifyToken, expenseRoutes);
app.use('/api/regions', verifyToken, regionRoutes);
app.use('/api/upload', verifyToken, uploadRoutes);
app.use('/api/settlements', verifyToken, settlementRoutes);
app.use('/api/resignations', verifyToken, resignationRoutes);
app.use('/api/admin', verifyToken, adminRoutes);

// SSE endpoint for real-time synchronization
app.get('/api/events', verifyFileToken, sseHandler);

// MongoDB Connection
function resolveMongoUri() {
  const rawUri = (process.env.MONGO_URI || '').trim();
  if (rawUri && !rawUri.includes('://:@')) {
    return rawUri;
  }
  const user = (process.env.MONGO_INITDB_ROOT_USERNAME || '').trim();
  const pass = (process.env.MONGO_INITDB_ROOT_PASSWORD || '').trim();
  const db = (process.env.MONGO_INITDB_DATABASE || 'office_manage_system').trim();
  const host = (process.env.MONGO_HOST || 'mongo').trim();
  if (user && pass) {
    return `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:27017/${encodeURIComponent(db)}?authSource=admin`;
  }
  return process.env.NODE_ENV === 'production'
    ? `mongodb://${host}:27017/${encodeURIComponent(db)}`
    : `mongodb://127.0.0.1:27017/${encodeURIComponent(db)}`;
}

const mongoUri = resolveMongoUri();

mongoose.connection.on('connected', () => {
  console.log('Connected to MongoDB (office_manage_system)');
});

mongoose.connection.on('error', (err) => {
  console.error('MongoDB connection error:', err.message);
});

mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB disconnected');
});

async function connectMongoWithRetry() {
  try {
    await mongoose.connect(mongoUri, {
      dbName: 'office_manage_system',
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 15000,
      socketTimeoutMS: 45000,
    });
  } catch (err) {
    console.error('Error connecting to MongoDB (retrying in 3s):', err.message);
    setTimeout(connectMongoWithRetry, 3000);
  }
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
  connectMongoWithRetry();
});
