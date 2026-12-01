import { defineConfig } from 'vite';
import { refreshRates } from './scripts/meralco.mjs';

function meralcoFeed() {
  let request;
  let expires = 0;
  return {
    name: 'meralco-rate-feed',
    configureServer(server) {
      server.middlewares.use('/meralco-rates.json', async (_req, res, next) => {
        if (!request || Date.now() >= expires) {
          expires = Date.now() + 15 * 60_000;
          request = refreshRates().catch(() => {
            expires = Date.now() + 60_000;
            return null;
          });
        }
        const feed = await request;
        if (!feed) return next();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(feed));
      });
    },
  };
}

export default defineConfig({ plugins: [meralcoFeed()] });
