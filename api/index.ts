// Vercel Node.js Function entrypoint.
// Express is exported from the shared server module so local and hosted APIs
// execute the same middleware and route handlers.
export { default } from '../server.ts';
