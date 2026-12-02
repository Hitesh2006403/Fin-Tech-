/**
 * FinSight / Uncertain Income Planner — Root Vercel API Entrypoint
 * Re-exports the Express application from backend/server.js.
 */
import app from '../backend/server.js';

export default app;
export { app };

