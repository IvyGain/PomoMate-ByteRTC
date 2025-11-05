import dotenv from "dotenv";
import path from "path";

// Load environment variables from the root .env file
dotenv.config({ path: path.resolve(__dirname, "../.env") });

// Debug: Check if environment variables are loaded
console.log("SUPABASE_URL:", process.env.SUPABASE_URL);
console.log("Current working directory:", process.cwd());
console.log("__dirname:", __dirname);

import { Hono } from "hono";
import { trpcServer } from "@hono/trpc-server";
import { appRouter } from "./trpc/app-router";
import { createContext } from "./trpc/create-context";
import { voice } from "./routes/voice";

// Middleware imports
import { securityMiddleware, developmentSecurity, productionSecurity } from "./middleware/security";
import { errorHandler, notFoundHandler, setupGlobalErrorHandlers } from "./middleware/error-handler";
import { apiRateLimit } from "./middleware/rate-limiter";
import { optionalAuth } from "./middleware/auth";

// Setup global error handlers
setupGlobalErrorHandlers();

const app = new Hono();

// Security middleware (CORS, security headers, etc.)
const isProduction = process.env.NODE_ENV === 'production';
// Temporarily disable security middleware for debugging
// app.use("*", isProduction ? productionSecurity : developmentSecurity);

// Global rate limiting for API endpoints
// Temporarily disable rate limiting for debugging
// app.use("/api/*", apiRateLimit);

// Optional authentication for all routes (adds user context if token provided)
// Temporarily disable auth middleware for debugging
// app.use("*", optionalAuth);

// tRPC server setup
app.use(
  "/api/trpc/*",
  trpcServer({
    endpoint: "/api/trpc",
    router: appRouter,
    createContext,
  })
);

// Voice API routes
app.route("/api/voice", voice);

// Health check endpoint
app.get("/", (c) => {
  return c.json({ 
    status: "ok", 
    message: "PomoMate ByteRTC API is running",
    version: "1.0.0",
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString()
  });
});

// Health check endpoint for load balancers
app.get("/health", (c) => {
  return c.json({ 
    status: "healthy",
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// 404 handler for unmatched routes
app.notFound(notFoundHandler());

// Global error handler (must be last)
app.onError(errorHandler());

export default app;
