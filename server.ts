import express from "express";
import path from "path";
import fs from "fs";

process.on('unhandledRejection', (reason) => {
  console.error('[FATAL] Unhandled Promise Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[FATAL] Uncaught Exception:', err);
});
import cookieParser from "cookie-parser";
import cors from "cors";
import compression from "compression";
import helmet from "helmet";
import dotenv from "dotenv";

// 1. Core Modular Routers (Stage 1 to 9 Architecture)
import authRoutes from "./src/routes/authRoutes";
import studentRoutes from "./src/routes/studentRoutes";
import teacherRoutes from "./src/routes/teacherRoutes";
import programRoutes from "./src/routes/programRoutes";
import classroomRoutes from "./src/routes/classroomRoutes";
import tuitionRoutes from "./src/routes/tuitionRoutes";
import loanRoutes from "./src/routes/loanRoutes";
import expenseRoutes from "./src/routes/expenseRoutes";
import attendanceRoutes from "./src/routes/attendanceRoutes";
import studyRoutes from "./src/routes/studyRoutes";
import researchRoutes from "./src/routes/researchRoutes";
import oralExamRoutes from "./src/routes/oralExamRoutes";
import lockerRoutes from "./src/routes/lockerRoutes";
import calendarRoutes from "./src/routes/calendarRoutes";
import mealRoutes from "./src/routes/mealRoutes";
import studentRequestRoutes from "./src/routes/studentRequestRoutes";
import transportRoutes from "./src/routes/transportRoutes";
import courseSelectionRoutes from "./src/routes/courseSelectionRoutes";
import counselingRoutes from "./src/routes/counselingRoutes";
import dataRoutes from "./src/routes/dataRoutes";
import systemRoutes from "./src/routes/systemRoutes";
import auditRoutes from "./src/routes/auditRoutes";
import monitoringRoutes from "./src/routes/monitoringRoutes";
import healthRoutes from "./src/routes/healthRoutes";
import userPhotosRoutes from "./src/routes/userPhotosRoutes";
import masterPinRoutes from "./src/routes/masterPinRoutes";
import discussionRoutes from "./src/routes/discussionRoutes";

// 2. Cross-cutting Infrastructure
import { logger, requestLogger } from "./src/lib/logger";
import { globalErrorHandler } from "./src/lib/errorHandler";
import { startMemoryMonitor } from "./src/lib/memoryMonitor";
import { maintenanceMiddleware } from "./src/lib/serverMaintenance";
import { startSystemHealthMonitor } from "./src/lib/systemHealthMonitor";
import { BUILD_INFO } from "./src/lib/buildInfo";
import { fetchAllUsersFromStorage, comparePassword, normalizeDigits } from "./src/lib/serverAuth";

dotenv.config();

// Enforce port 3000 as default for AI Studio / Runflare dev environment, honoring --port CLI args
const portArgIndex = process.argv.indexOf('--port');
const portFromArg = portArgIndex !== -1 && process.argv[portArgIndex + 1] ? parseInt(process.argv[portArgIndex + 1], 10) : null;
const envPort = process.env.APP_PORT || (process.env.PORT && process.env.PORT !== '8080' ? process.env.PORT : null);
const PORT = portFromArg || (envPort ? parseInt(envPort, 10) : 3000);

async function startServer() {
  const app = express();

  // Trust reverse proxy (Liara / Nginx / Cloudflare)
  app.set("trust proxy", 1);

  // Helmet HTTP Security Headers
  app.use(helmet({ contentSecurityPolicy: false }));

  // Cross-Origin Resource Sharing (CORS) Configuration
  const defaultAllowedOrigins = [
    'https://hosoonsamaneh.ir',
    'https://www.hosoonsamaneh.ir',
  ];
  const envAllowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(origin => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOriginsSet = new Set([...defaultAllowedOrigins, ...envAllowedOrigins]);

  app.use(cors({
    origin: (origin, callback) => {
      // Allow requests with no Origin header (mobile apps, PWA, internal tools, health checks)
      if (!origin) {
        return callback(null, true);
      }
      const normalizedOrigin = origin.trim().replace(/\/+$/, '');
      if (allowedOriginsSet.has(normalizedOrigin)) {
        return callback(null, true);
      }
      if (process.env.NODE_ENV !== 'production') {
        try {
          const parsedUrl = new URL(normalizedOrigin);
          if (parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1') {
            return callback(null, true);
          }
        } catch {
          // Ignore malformed Origin header
        }
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-TOKEN'],
  }));

  // Compression Middleware (excluding SSE stream /api/sync/events)
  app.use(compression({
    filter: (req, res) => {
      if (req.headers['accept'] === 'text/event-stream' || req.path.includes('/sync/events')) {
        return false;
      }
      return compression.filter(req, res);
    }
  }) as any);

  // Standard Body Parsing & Cookie Parser
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));
  app.use(cookieParser());

  // Structured Logging for all Incoming Requests
  app.use(requestLogger);

  // System Maintenance Mode Enforcement (bypassed by Super Admin, Education Manager, Finance Manager)
  app.use(maintenanceMiddleware);

  // Anti-stale cache policy for API endpoints to prevent stale browser and proxy caching
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    next();
  });

  // Unauthenticated diagnostic endpoints for version tracking and container health checks (MOVED TO TOP BEFORE ALL ROUTERS)
  app.get('/api/version', (_req, res) => {
    res.json({
      commit: BUILD_INFO.version,
      buildTime: BUILD_INFO.buildTime,
      features: BUILD_INFO.features,
      uptime: Math.floor(process.uptime()),
      nodeVersion: process.version,
      env: process.env.NODE_ENV || 'production',
      startTime: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    });
  });

  app.get('/api/healthz', (_req, res) => {
    res.json({ ok: true, uptime: process.uptime() });
  });

  app.use('/', healthRoutes);
  app.use('/api', healthRoutes);

  // Mount Modular Application Routers
  app.use('/api/auth', authRoutes);
  app.use('/api/students', studentRoutes);
  app.use('/api/teachers', teacherRoutes);
  app.use('/api/programs', programRoutes);
  app.use('/api/classrooms', classroomRoutes);
  app.use('/api/tuition', tuitionRoutes);
  app.use('/api/loans', loanRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/study', studyRoutes);
  app.use('/api/research', researchRoutes);
  app.use('/api/oral-exams', oralExamRoutes);
  app.use('/api/lockers', lockerRoutes);
  app.use('/api/calendar', calendarRoutes);
  app.use('/api/meals', mealRoutes);
  app.use('/api/requests', studentRequestRoutes);
  app.use('/api/transport', transportRoutes);
  app.use('/api/course-selection', courseSelectionRoutes);
  app.use('/api/counseling', counselingRoutes);
  app.use('/api/system', systemRoutes);
  app.use('/api/audit', auditRoutes);
  app.use('/api/monitor', monitoringRoutes);
  app.use('/api/user-photos', userPhotosRoutes);
  app.use('/api/master-pin', masterPinRoutes);
  app.use('/api/discussion', discussionRoutes);
  app.use('/api', dataRoutes);

  // System Health Check Endpoint
  app.get("/health", (_req, res) => {
    try {
      const memory = process.memoryUsage();
      return res.status(200).json({
        status: "ok",
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        version: "1.0.1",
        nodeVersion: process.version,
        environment: process.env.NODE_ENV || "development",
        memory: {
          rssMb: Math.round((memory.rss / 1024 / 1024) * 100) / 100,
          heapTotalMb: Math.round((memory.heapTotal / 1024 / 1024) * 100) / 100,
          heapUsedMb: Math.round((memory.heapUsed / 1024 / 1024) * 100) / 100,
        },
        services: {
          mysqlConfigured: true,
          primaryDatabase: "MySQL 8.0 (Runflare)"
        }
      });
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Health check failed";
      return res.status(503).json({ status: "error", message });
    }
  });

  // Serve Static Assets (Public Directory)
  app.use(express.static(path.join(process.cwd(), 'public')));

  // Client SPA Serving & Static Asset Handling
  const distPath = path.join(process.cwd(), 'dist');
  const hasDist = fs.existsSync(distPath) && fs.existsSync(path.join(distPath, 'index.html'));

  if (hasDist || process.env.NODE_ENV === "production") {
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.includes('/assets/')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      }
    }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const indexPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(200).send('<!DOCTYPE html><html><body><h1>سیستم در حال بارگذاری اولیه است...</h1><p>لطفاً چند لحظه دیگر صفحه را تازه‌سازی نمایید.</p></body></html>');
      }
    });
  } else {
    try {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } catch (vErr) {
      console.warn('[Vite Dev Server Notice]:', vErr);
    }
  }

  // Universal Global Error Handler for API routes
  app.use(globalErrorHandler);

  console.log('BOOT', {
    timestamp: new Date().toISOString(),
    version: process.env.GIT_COMMIT || 'unknown',
    nodeVersion: process.version,
    port: PORT
  });

  const server = app.listen(PORT, "0.0.0.0", () => {
    logger.info(`[Production Server] running on http://0.0.0.0:${PORT}`);
    
    // Asynchronous database verification and index creation
    (async () => {
      try {
        const { isMysqlConfigured, validateMysqlConfig, testMysqlConnection, ensurePerformanceIndexes } = await import("./src/lib/databaseAbstraction");
        if (isMysqlConfigured) {
          console.log('[Startup] Validating MySQL Configuration...');
          const validation = validateMysqlConfig();
          if (validation.isValid) {
            console.log('[Startup] Testing MySQL Connection...');
            const isOk = await testMysqlConnection();
            if (isOk) {
              console.log('[Startup] MySQL connected successfully! Creating schemas/indexes...');
              await ensurePerformanceIndexes();
            } else {
              console.error('[Startup Error] MySQL database is not reachable right now. Server will start, but db-status endpoint should be checked.');
            }
          } else {
            console.error('[Startup Error] MySQL configuration is invalid. Please check your environment variables.');
          }
        }
      } catch (idxErr: any) {
        logger.warn('[Startup] Database initialization notice:', idxErr?.message || idxErr);
      }
    })();

    // Automated memory monitoring
    startMemoryMonitor(5 * 60 * 1000, 450);
    startSystemHealthMonitor(10 * 60 * 1000);

    // Automated database backup scheduler
    import('./src/lib/serverBackupEngine').then(mod => {
      mod.initScheduledBackupService();
      logger.info('[System] Automated database backup scheduler initialized.');
    }).catch(() => {});

    // Initialize monitoring infrastructure & purge scheduler
    import('./src/lib/monitoringService').then(mod => {
      mod.initMonitoringDatabase().catch(() => {});
      mod.startMonitoringPurgeScheduler();
      logger.info('[Monitoring] Zero-overhead monitoring database & retention scheduler initialized.');
    }).catch(() => {});

    // Non-blocking student_photos MySQL table initialization (never blocks or crashes server startup)
    import('./src/lib/userPhotoStore').then(mod => {
      mod.userPhotoVault.initStudentPhotosTableAsync().catch(err => {
        console.error('[STORAGE_FAILURE] [student_photos init]:', err?.message || err);
      });
    }).catch(err => {
      console.error('[STORAGE_FAILURE] [student_photos import]:', err?.message || err);
    });

    // Automated 24-hour audit logs cleanup scheduler (purges logs older than 30 days)
    setInterval(async () => {
      try {
        const { getMysqlPool } = await import('./src/lib/databaseAbstraction');
        const pool = getMysqlPool();
        if (pool) {
          const [res]: any = await pool.execute(`DELETE FROM audit_logs WHERE created_at < DATE_SUB(NOW(), INTERVAL 30 DAY)`);
          logger.info(`[Audit Cron] Automated 30-day cleanup purged ${res?.affectedRows || 0} old audit logs.`);
        }
      } catch (e) {
        logger.warn('[Audit Cron Notice] Automated cleanup notice:', e);
      }
    }, 24 * 60 * 60 * 1000);
  });

  // Graceful Shutdown Handlers
  const handleShutdown = (signal: string) => {
    logger.warn(`[Process] Received ${signal}. Starting graceful shutdown...`);
    server.close(() => {
      logger.info('[Process] HTTP server closed gracefully.');
      process.exit(0);
    });
    setTimeout(() => {
      logger.error('[Process] Forcefully terminating server after timeout.');
      process.exit(1);
    }, 10000);
  };

  process.on("SIGTERM", () => handleShutdown("SIGTERM"));
  process.on("SIGINT", () => handleShutdown("SIGINT"));
}

// Global Safety Nets for Uncaught Process Errors
process.on("uncaughtException", (error) => {
  logger.error("[CRITICAL FATAL EXCEPTION]", error);
});

process.on("unhandledRejection", (reason) => {
  logger.error("[CRITICAL UNHANDLED REJECTION]", reason);
});

startServer();

// Final Diagnostic & Secure MySQL deployment trigger


// Deployment trigger comment for Runflare redeploy
// Deployment sync trigger

