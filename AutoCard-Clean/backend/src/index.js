import "dotenv/config";
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import path from "path";
import fs from "fs";
import zlib from "zlib";
import { fileURLToPath } from "url";
import prisma from "./prismaClient.js";
import { startDailyShortageEmailScheduler } from "./utils/shortageEmailScheduler.js";
import { startAcademicYearScheduler } from "./utils/academicYearScheduler.js";
import authRouter from "./routes/auth.js";
import employeesRouter from "./routes/employees.js";
// CUSTOMER ROUTES COMMENTED OUT
// import customersRouter from "./routes/customers.js";
import onboardingRouter from "./routes/onboarding.js";
import requestsRouter, { expireStaleApprovedRequests } from "./routes/requests.js";
import salesProductsRouter from "./routes/salesProducts.js";
import leaveTypesRouter from "./routes/leaveTypes.js";
import leaveRouter from "./routes/leave.js";
import holidaysRouter from "./routes/holidays.js";
import attendanceRouter from "./routes/attendance.js";
import contactRoutes from "./routes/email.js";
import rolesAccessRouter from "./routes/rolesAccess.js";
import shiftRouter from "./routes/shiftRoutes.js";
import rolesRouter from "./routes/roles.js";
import usersRouter from "./routes/users.js";
import locationRouter from "./routes/locationRoutes.js";
import rosterRouter from "./routes/rosterRoutes.js";
import projectsRouter from "./routes/projects.js";
import servicesRouter from "./routes/services.js";
import customersRouter from "./routes/customers.js";
import supportRouter from "./routes/support.js";
import inventoryRouter from "./routes/inventory.js";
import toolSettingsRouter from "./routes/toolSettings.js";

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 4000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function logDatabaseConnection() {
  try {
    await prisma.$connect();
    console.log("✅ Database connected successfully.");
  } catch (error) {
    console.error("❌ Database connection failed:", error.message);
    // Don't exit - let the server continue running
    // Database may reconnect automatically
  }
}

// Keep database connection alive with periodic health checks
function startDatabaseHealthCheck() {
  // Check database connection every 5 minutes
  const HEALTH_CHECK_INTERVAL = 5 * 60 * 1000; // 5 minutes
  
  setInterval(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      console.log("🔄 Database connection is healthy");
    } catch (error) {
      console.error("⚠️ Database health check failed:", error.message);
      // Try to reconnect
      try {
        await prisma.$connect();
        console.log("✅ Database reconnected");
      } catch (reconnectError) {
        console.error("❌ Database reconnection failed:", reconnectError.message);
      }
    }
  }, HEALTH_CHECK_INTERVAL);
}

// ==================== CORS CONFIGURATION ====================
// Parse allowed origins from environment variable (comma-separated)
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "http://localhost:5173,https://techwareautomation.in,https://www.techwareautomation.in,https://api.techwareautomation.in")
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean);

console.log("🌐 Environment:", process.env.NODE_ENV || 'development');
console.log("🌐 Allowed CORS origins:", allowedOrigins);

// Optional: Pattern matching for dynamic deployments
// Handle both string "true" and boolean true, trim whitespace
const allowVercelPreviewsValue = (process.env.ALLOW_VERCEL_PREVIEWS || "").toString().trim().toLowerCase();
const allowHostingerValue = (process.env.ALLOW_HOSTINGER_SITES || "").toString().trim().toLowerCase();

const allowVercelPattern = allowVercelPreviewsValue !== "false";
const allowHostingerPattern = allowHostingerValue === "true";

// Updated regex to match all Vercel deployment URLs including previews
// This pattern matches: https://anything.vercel.app (including hyphens, numbers, letters)
const vercelPattern = /^https:\/\/[a-zA-Z0-9-]+\.vercel\.app$/i;
const hostingerPattern = /^https:\/\/.*\.hostinger\.site$/i;
const hostingerWebPattern = /^https:\/\/.*\.hostingersite\.com$/i;

console.log("🔍 ALLOW_VERCEL_PREVIEWS env value:", JSON.stringify(process.env.ALLOW_VERCEL_PREVIEWS), "→ trimmed:", JSON.stringify(allowVercelPreviewsValue));
console.log("🔍 allowVercelPattern boolean:", allowVercelPattern);

if (allowVercelPattern) {
  console.log("🌐 Vercel preview deployments: ENABLED ✅");
}
if (allowHostingerPattern) {
  console.log("🌐 Hostinger site deployments: ENABLED ✅");
}

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests without Origin (like Postman, curl, etc.)
    if (!origin) {
      console.log("✅ CORS allowed: No origin header (direct request)");
      return callback(null, true);
    }

    // Exact origins match
    if (allowedOrigins.includes(origin)) {
      console.log("✅ CORS allowed (exact match):", origin);
      return callback(null, true);
    }

    // Vercel deployments pattern matching
    if (allowVercelPattern && vercelPattern.test(origin)) {
      console.log("✅ CORS allowed (Vercel pattern):", origin);
      return callback(null, true);
    }

    // Hostinger deployments pattern matching
    if (
      allowHostingerPattern &&
      (hostingerPattern.test(origin) || hostingerWebPattern.test(origin))
    ) {
      console.log("✅ CORS allowed (Hostinger pattern):", origin);
      return callback(null, true);
    }

    // Blocked - log detailed information
    console.log("❌ CORS BLOCKED:", origin);
    console.log("   - allowedOrigins:", allowedOrigins);
    console.log("   - allowVercelPattern:", allowVercelPattern);
    console.log("   - vercelPattern.test(origin):", vercelPattern.test(origin));
    console.log("   - allowHostingerPattern:", allowHostingerPattern);
    console.log("   - hostingerPattern.test(origin):", hostingerPattern.test(origin));
    console.log("   - Is in allowedOrigins:", allowedOrigins.includes(origin));
    return callback(null, false);
  },

  credentials: true,

  methods: [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
  ],

  allowedHeaders: [
    "Content-Type",
    "Authorization",
  ],

  exposedHeaders: [
    "Content-Length",
    "X-Request-Id",
  ],

  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));

// Lightweight gzip compression for JSON responses > 1KB
app.use((req, res, next) => {
  const acceptEncoding = req.headers["accept-encoding"] || "";
  if (!acceptEncoding.includes("gzip")) return next();

  const origJson = res.json.bind(res);
  res.json = (body) => {
    const jsonStr = JSON.stringify(body);
    if (jsonStr.length < 1024) {
      return origJson(body);
    }
    zlib.gzip(Buffer.from(jsonStr), (err, compressed) => {
      if (err) return origJson(body);
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Vary", "Accept-Encoding");
      res.send(compressed);
    });
  };
  next();
});

// ✅ Express 5 compatible
app.options(/.*/, cors(corsOptions));

// ==================== MIDDLEWARE ====================
const contactLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again after a minute.",
  },
});

app.use("/api/contact", contactLimiter);

// Security headers
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

// Brute-force protection on auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many login attempts. Please try again after 15 minutes." },
});
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/forgot-password", authLimiter);

app.use(express.json({ limit: "50mb" }));

// Global API request & error logger for backend terminal
app.use((req, res, next) => {
  if (req.originalUrl.startsWith("/api")) {
    console.log(`➡️ [${req.method}] ${req.originalUrl}`, req.body && Object.keys(req.body).length > 0 ? { data: req.body } : "");
    res.on("finish", () => {
      if (res.statusCode >= 400) {
        console.error(`❌ [${req.method}] ${req.originalUrl} -> ${res.statusCode}`);
      } else {
        console.log(`✅ [${req.method}] ${req.originalUrl} -> ${res.statusCode}`);
      }
    });
  }
  next();
});
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// ==================== ROUTES ====================
app.get("/", (_req, res) => {
  res.json({
    status: "OK",
    server: "Techware backend running",
    health: "/api/health"
  });
});

app.get("/favicon.ico", (_req, res) => {
  res.status(204).end();
});

// Serve uploaded files across both local and Hostinger production layouts
const staticOptions = {
  setHeaders: (res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  },
};

// Persistent Hostinger shared uploads directory
const hostingerSharedBase = "/home/u553274077/shared_uploads";
if (fs.existsSync(hostingerSharedBase)) {
  app.use("/uploads", express.static(hostingerSharedBase, staticOptions));
  app.use("/api/uploads", express.static(hostingerSharedBase, staticOptions));
}

// 1. Path relative to src: backend/uploads
const uploadsFromDir = path.join(__dirname, "../uploads");
app.use("/uploads", express.static(uploadsFromDir, staticOptions));
app.use("/api/uploads", express.static(uploadsFromDir, staticOptions));

// 2. Path relative to current working directory: ./uploads or ./backend/uploads
const uploadsFromCwd = path.resolve("uploads");
const uploadsFromCwdBackend = path.resolve("backend/uploads");
if (fs.existsSync(uploadsFromCwd)) {
  app.use("/uploads", express.static(uploadsFromCwd, staticOptions));
  app.use("/api/uploads", express.static(uploadsFromCwd, staticOptions));
}
if (fs.existsSync(uploadsFromCwdBackend)) {
  app.use("/uploads", express.static(uploadsFromCwdBackend, staticOptions));
  app.use("/api/uploads", express.static(uploadsFromCwdBackend, staticOptions));
}

// 3. Fallback direct file streamer for /uploads and /api/uploads
app.get(["/uploads/*", "/api/uploads/*"], (req, res, next) => {
  // Extract relative path after /uploads/ or /api/uploads/
  const relativePath = req.path.replace(/^\/(api\/)?uploads\//, "");
  const candidates = [
    path.join(hostingerSharedBase, relativePath),
    path.join("/home/u553274077/shared_uploads/inventory", path.basename(relativePath)),
    path.join("/home/u553274077/shared_uploads", relativePath),
    path.join(__dirname, "../uploads", relativePath),
    path.join(__dirname, "../../uploads", relativePath),
    path.join(__dirname, "../../../uploads", relativePath),
    path.join(process.cwd(), "uploads", relativePath),
    path.join(process.cwd(), "backend", "uploads", relativePath),
    path.join(process.cwd(), "../uploads", relativePath),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      return res.sendFile(path.resolve(candidate));
    }
  }

  return res.status(404).json({
    error: "File Not Found",
    message: `Uploaded file not found on server for path: ${relativePath}`,
    searchedPaths: process.env.NODE_ENV !== "production" ? candidates : undefined,
  });
});

// API Routes
app.use("/api/auth", authRouter);
app.use("/api/employees", employeesRouter);
app.use("/api/customers", customersRouter);
app.use("/api/onboarding", onboardingRouter);
app.use("/api/requests", requestsRouter);
app.use("/api/sales-products", salesProductsRouter);
app.use("/api/leave-types", leaveTypesRouter);
app.use("/api/leave", leaveRouter);
app.use("/api/holidays", holidaysRouter);
app.use("/api/attendance", attendanceRouter);
app.use("/api/contact", contactRoutes);
app.use("/api/roles-access", rolesAccessRouter);
app.use("/api/roles", rolesRouter);
app.use("/api/users", usersRouter);
app.use("/api/shifts", shiftRouter);
app.use("/api/locations", locationRouter);
app.use("/api/roster", rosterRouter);
app.use("/api/projects", projectsRouter);
app.use("/api/services", servicesRouter);
app.use("/api/support", supportRouter);
app.use("/api/inventory", inventoryRouter);
app.use("/api/tools-settings", toolSettingsRouter);

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    status: "OK",
    server: "running"
  });
});

// ==================== SERVER STARTUP ====================
// Only start the server if not in serverless environment (Vercel)
if (process.env.VERCEL !== "1") {
  const server = app.listen(PORT, "0.0.0.0", async () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    await logDatabaseConnection();
    startDatabaseHealthCheck();

    // Auto-clean stale approved uncollected inventory requests every 30 minutes
    try {
      // startDailyShortageEmailScheduler();
      startAcademicYearScheduler();
      expireStaleApprovedRequests();
      setInterval(() => {
        expireStaleApprovedRequests();
      }, 30 * 60 * 1000);
      console.log("⏰ Stale approved requests auto-expiry job initialized (every 30m)");
    } catch (schedErr) {
      console.warn("⚠️ Failed to start auto-expiry scheduler:", schedErr);
    }
  });

  // Handle server errors
  server.on('error', (error) => {
    console.error('❌ Server error:', error);
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use`);
    }
  });

  let isShuttingDown = false;

  const shutdown = async () => {
    if (isShuttingDown) {
      return;
    }

    isShuttingDown = true;
    console.log("Stopping Server...");

    await new Promise((resolve) => {
      server.close(() => resolve());
    });

    await prisma.$disconnect();

    console.log("Server Stopped.");
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

// Log database connection on startup (for serverless too)


// Export for Vercel serverless
export default app;
