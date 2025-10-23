import { createTRPCReact } from "@trpc/react-query";
import { httpLink } from "@trpc/client";
// import type { AppRouter } from "@/backend/trpc/app-router";
import superjson from "superjson";

// Temporary type for testing
type AppRouter = any;

export const trpc = createTRPCReact<AppRouter>();

const getBaseUrl = () => {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  // Return localhost for development
  return "http://localhost:3000";
};

export const trpcClient = trpc.createClient({
  links: [
    httpLink({
      url: `${getBaseUrl()}/api/trpc`,
      transformer: superjson,
    }),
  ],
});
