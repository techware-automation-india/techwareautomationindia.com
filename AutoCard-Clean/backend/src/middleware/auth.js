import "dotenv/config";
import jwt from "jsonwebtoken";
import prisma from "../prismaClient.js";

if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  throw new Error("FATAL: JWT_SECRET environment variable is required in production.");
}

const JWT_SECRET = process.env.JWT_SECRET || "dev_secret";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

// Short-lived cache (30s) so requireAuth doesn't hit DB on every single request
const activeUserCache = new Map();
const CACHE_TTL_MS = 30 * 1000;

// Sign a JWT for an authenticated user.
export function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

// Express middleware: require a valid Bearer token and active user.
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "Authentication required." });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const now = Date.now();
    const cached = activeUserCache.get(decoded.id);
    if (!cached || cached.expiresAt <= now) {
      const dbUser = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { id: true, isActive: true },
      });
      if (!dbUser || dbUser.isActive === false) {
        activeUserCache.delete(decoded.id);
        return res.status(401).json({ message: "Account is deactivated or no longer exists." });
      }
      activeUserCache.set(decoded.id, { isActive: true, expiresAt: now + CACHE_TTL_MS });
    }
    req.user = decoded;
    next();
  } catch (err) {
    console.log("❌ [Auth Middleware] Token verification failed:", err.message);
    return res.status(401).json({ message: "Invalid or expired session." });
  }
}

// Express middleware factory: require a specific role (after requireAuth).
export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      return res.status(403).json({ message: "You do not have access to this resource." });
    }
    next();
  };
}
