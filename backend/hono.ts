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
app.use("*", isProduction ? productionSecurity : developmentSecurity);

// Global rate limiting for API endpoints
app.use("/api/*", apiRateLimit);

// Optional authentication for all routes (adds user context if token provided)
app.use("*", optionalAuth);

// tRPC server setup
app.use(
  "/trpc/*",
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
