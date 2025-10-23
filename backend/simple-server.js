import { Hono } from 'hono';
import { serve } from '@hono/node-server';

const app = new Hono();

// Health check endpoint
app.get('/', (c) => {
  return c.json({ 
    status: "ok", 
    message: "PomoMate ByteRTC API is running",
    version: "1.0.0",
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString()
  });
});

// Health check endpoint for load balancers
app.get('/health', (c) => {
  return c.json({ 
    status: "healthy",
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// API test endpoint
app.get('/api/test', (c) => {
  return c.json({
    message: "API is working",
    timestamp: new Date().toISOString()
  });
});

const port = process.env.PORT || 3000;

console.log(`Starting simple server on port ${port}`);

serve({
  fetch: app.fetch,
  port: Number(port),
}, (info) => {
  console.log(`Server is running on http://localhost:${info.port}`);
});