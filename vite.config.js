import { defineConfig } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

function adminRouteRewrite() {
  const rewriteMiddleware = (req, _res, next) => {
    if (req.url && /^\/admin(\/.*)?(\?.*)?$/.test(req.url) && !req.url.startsWith('/admin.html')) {
      const qIndex = req.url.indexOf('?');
      const query = qIndex >= 0 ? req.url.slice(qIndex) : '';
      req.url = `/admin.html${query}`;
    }
    next();
  };

  return {
    name: 'dclm-admin-route-rewrite',
    configureServer(server) {
      server.middlewares.use(rewriteMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewriteMiddleware);
    },
  };
}

export default defineConfig({
  plugins: [adminRouteRewrite()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin.html'),
      },
    },
  },
});
