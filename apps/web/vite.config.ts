import { defineConfig, loadEnv, type Plugin } from 'vite';
import { cpSync, createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { createRequire } from 'node:module';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

/**
 * Puts the developer-tools guard (disable-devtool + src/guard/head-guard.js) inline at the very top of
 * <head>, so it runs before anything else on the page.
 */
function headGuard(mode: string): Plugin {
  const require = createRequire(import.meta.url);
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const setting = env.VITE_DEVTOOLS_GUARD ?? process.env.VITE_DEVTOOLS_GUARD ?? 'on';
  const api = (env.VITE_API_URL ?? process.env.VITE_API_URL ?? '').replace(/\/+$/, '').replace(/[^\w:/.\-]/g, '');
  return {
    name: 'kaned-head-guard',
    transformIndexHtml() {
      const lib = readFileSync(require.resolve('disable-devtool'), 'utf8');
      const guard = readFileSync(fileURLToPath(new URL('./src/guard/head-guard.js', import.meta.url)), 'utf8').replace('__GUARD_SETTING__', setting === 'off' ? 'off' : 'on').replace('__API_BASE__', api);
      return [{ tag: 'script', children: `${lib}\n${guard}`, injectTo: 'head' }];
    },
  };
}

/**
 * Stamps each build with an id and writes it to /version.json, so open tabs can tell
 * a new version has been deployed (see src/lib/updater.ts).
 */
const BUILD_ID = (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 12) || Date.now().toString(36);
function buildVersion(): Plugin {
  return {
    name: 'kaned-build-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID }) });
    },
  };
}

/**
 * Browser tools (prompt 12) run fully offline: the OCR worker, its WebAssembly core and language data, and the
 * whiteboard's fonts are served from Kaned itself (/vendor/…), never from a CDN. Served from node_modules in dev,
 * copied into dist on build.
 */
function vendorAssets(): Plugin {
  const require = createRequire(import.meta.url);
  // The package's folder, also for packages whose "exports" hide package.json.
  const pkg = (name: string) => {
    for (const base of require.resolve.paths(name) ?? []) if (existsSync(join(base, name, 'package.json'))) return join(base, name);
    return dirname(require.resolve(`${name}/package.json`));
  };
  const dirs: Record<string, () => { dir: string | string[]; keep?: (f: string) => boolean }> = {
    'vendor/ocr/worker': () => ({ dir: join(pkg('tesseract.js'), 'dist'), keep: (f) => /^worker\.min\.js$/.test(f) }),
    'vendor/ocr/core': () => ({ dir: pkg('tesseract.js-core'), keep: (f) => /^tesseract-core(-simd|-relaxedsimd)?-lstm\.wasm\.js$/.test(f) }),
    'vendor/ocr/lang': () => ({ dir: ['vie', 'eng'].map((l) => join(pkg(`@tesseract.js-data/${l}`), '4.0.0_best_int')) }),
    'vendor/excalidraw': () => ({ dir: join(pkg('@excalidraw/excalidraw'), 'dist', 'prod') , keep: (f) => f === 'fonts' }),
  };
  const TYPES: Record<string, string> = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.gz': 'application/gzip', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
  return {
    name: 'kaned-vendor-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url ?? '').split('?')[0]!);
        for (const [prefix, at] of Object.entries(dirs)) {
          if (!url.startsWith(`/${prefix}/`)) continue;
          const rel = url.slice(prefix.length + 2);
          if (rel.includes('..')) break;
          const { dir, keep } = at();
          if (keep && !keep(rel.split('/')[0]!)) break;
          const file = ([] as string[]).concat(dir).map((d) => join(d, rel)).find((f) => existsSync(f) && statSync(f).isFile());
          if (!file) break;
          res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
          createReadStream(file).pipe(res);
          return;
        }
        next();
      });
    },
    writeBundle(opts) {
      const out = opts.dir ?? 'dist';
      for (const [prefix, at] of Object.entries(dirs)) {
        const { dir, keep } = at();
        for (const d of ([] as string[]).concat(dir)) for (const f of readdirSync(d)) if (!keep || keep(f)) cpSync(join(d, f), join(out, prefix, f), { recursive: true });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), headGuard(mode), buildVersion(), vendorAssets()],
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(BUILD_ID) },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Point at the source so editing the shared package is instant in dev
      // and Vercel never builds against a stale dist.
      '@kaned/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // Fail loudly instead of drifting to 5174, 5175... (`npm run dev` frees
    // ports held by an old Kaned dev server first; see scripts/free-ports.mjs).
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_API ?? 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  // citation-js plugins must share one pre-bundled core in dev, or they register on a copy.
  optimizeDeps: { include: ['@citation-js/core', '@citation-js/plugin-doi', '@citation-js/plugin-bibtex', '@citation-js/plugin-csl'] },
  // Kai's on-device model runs in a module worker that loads its runtime on demand.
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          query: ['@tanstack/react-query', 'axios'],
        },
      },
    },
  },
}));
