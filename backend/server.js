require('dotenv').config();

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const connectDB = require('./config/db');

const app = express();
const startedAt = Date.now();

// --- database ---
connectDB();

// --- security headers ---
app.use(
  helmet({
    // resumes are opened from a different origin (the frontend host)
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false
  })
);

// --- CORS ---
// The frontend runs as its own app (default http://localhost:5173).
// Set CORS_ORIGIN in .env to a comma separated list of allowed origins.
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // tools like Postman/curl send no Origin header
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
    exposedHeaders: ['X-Request-Id', 'Content-Disposition']
  })
);

// --- body parsing & compression ---
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(compression());

// --- request id + logging ---
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});

if (process.env.NODE_ENV !== 'test') {
  morgan.token('id', (req) => req.id);
  app.use(morgan(':id :method :url :status :response-time ms'));
}

// --- rate limiting on the auth surface ---
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT) || 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Please try again after 15 minutes.' }
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.API_RATE_LIMIT) || 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Slow down a little.' }
});

// --- uploaded resumes are served by the API, not the frontend ---
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), { maxAge: '1d' }));

// --- API routes ---
app.use('/api/auth', authLimiter, require('./routes/authRoutes'));
app.use('/api/public', require('./routes/publicRoutes'));
app.use('/api/messages', require('./routes/messageRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/student', apiLimiter, require('./routes/studentRoutes'));
app.use('/api/company', apiLimiter, require('./routes/companyRoutes'));
app.use('/api/admin', apiLimiter, require('./routes/adminRoutes'));

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'ok',
    service: 'placement-portal-api',
    version: require('./package.json').version,
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    time: new Date().toISOString()
  });
});

// root of the API
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Placement Portal API. The frontend is a separate app (see ../frontend).',
    health: '/api/health'
  });
});

// unknown API route
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.originalUrl} not found`, requestId: req.id });
});

// --- central error handler ---
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message || 'Internal server error';

  if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  }
  if (err.name === 'CastError') {
    status = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  }
  if (err.code === 11000) {
    status = 400;
    const field = Object.keys(err.keyValue || {}).join(', ');
    message = `Duplicate value for ${field || 'field'}`;
  }
  if (err.code === 'LIMIT_FILE_SIZE') {
    status = 400;
    message = `Resume is too large. Maximum ${process.env.MAX_RESUME_MB || 5} MB allowed`;
  }
  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    status = 400;
    message = 'Unexpected file field. Use the field name "resume"';
  }
  if (err.message && err.message.startsWith('Origin ')) {
    status = 403;
  }
  if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body is too large';
  }

  if (status >= 500) console.error(`[${req.id}]`, err);

  res.status(status).json({ success: false, message, requestId: req.id });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Placement Portal API running on http://localhost:${PORT}`);
  console.log(`Allowed CORS origins: ${allowedOrigins.join(', ')}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
});

module.exports = app;
