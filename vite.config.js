import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { spawn } from 'child_process'
import http from 'http'

function createApiProxyConfig() {
  return {
    '/api': {
      target: 'http://127.0.0.1:3001',
      changeOrigin: true,
      secure: false,
      configure: (proxy) => {
        proxy.on('error', (_err, _req, res) => {
          if (res && !res.headersSent) {
            res.writeHead(503, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              error: 'Backend server is starting or temporarily unreachable (HTTP 503).',
              code: 'BACKEND_UNAVAILABLE',
              status: 503
            }));
          }
        });
      }
    }
  };
}

/**
 * Auto-starts the backend Express server on port 3001 when running Vite dev or preview server,
 * so the user never has to remember to manually run `npm run server` separately.
 */
function autoBackendPlugin() {
  let backendProc = null;

  const ensureBackendHooks = (httpServer) => {
    if (!backendProc) {
      const ping = http.get('http://127.0.0.1:3001/api/health', () => {
        // Backend is already listening
      });
      ping.on('error', () => {
        if (!backendProc) {
          backendProc = spawn('node', ['backend/server.js'], {
            stdio: 'inherit'
          });
          backendProc.on('error', (err) => {
            console.warn('[FinSight] Auto-starting backend process error:', err.message);
          });
          backendProc.on('exit', () => {
            backendProc = null;
          });
        }
      });
    }

    const killBackend = () => {
      if (backendProc) {
        try { backendProc.kill(); } catch {}
        backendProc = null;
      }
    };

    process.on('SIGINT', killBackend);
    process.on('SIGTERM', killBackend);
    process.on('exit', killBackend);
    httpServer?.on('close', killBackend);
  };

  return {
    name: 'auto-backend-server',
    configureServer(server) {
      ensureBackendHooks(server.httpServer);
    },
    configurePreviewServer(server) {
      ensureBackendHooks(server.httpServer);
    }
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), autoBackendPlugin()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: createApiProxyConfig()
  },
  preview: {
    host: true,
    port: 5173,
    proxy: createApiProxyConfig()
  }
})
