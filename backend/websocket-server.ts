import { webSocketHandler } from './services/websocket-handler';

/**
 * WebSocket Server Entry Point
 * This file initializes and starts the WebSocket server for real-time communication
 */

// Initialize WebSocket server
const wss = webSocketHandler.initialize();

console.log('WebSocket server initialized');

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, closing WebSocket server...');
  webSocketHandler.close();
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT received, closing WebSocket server...');
  webSocketHandler.close();
  process.exit(0);
});

// Export for potential use in other modules
export { wss, webSocketHandler };