import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Dev-only: answers `/downloads/…` from `desktop/out`, as nginx does online from its own folder (the routes of deploy/nginx), so the download page can be seen under
 * `vite dev`. `latest.json` is written by `node desktop/describePackages.mjs`; without it the page says that nothing can be downloaded.
 *
 * @param {string} rootDir
 */
export function createDownloadsPlugin(rootDir) {
  return {
    name: 'desktop-downloads',
    configureServer(server) {
      server.middlewares.use('/downloads', (req, res) => {
        const name = /^\/(latest\.json|urbanicompta_[\w.+-]+\.(?:deb|zip)(?:\.asc)?)$/.exec(req.url.split('?')[0])?.[1];
        const file = name && join(rootDir, 'desktop/out', name);
        if (!file || !existsSync(file)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('Content-Type', name.endsWith('.json') ? 'application/json' : 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
  };
}
