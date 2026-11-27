import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-app-branding',
        transformIndexHtml(html: string): string {
          const cfgPath = path.resolve(__dirname, 'app.config.json');
          if (!fs.existsSync(cfgPath)) return html;
          try {
            const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
              appName?: string;
              appTagline?: string;
              appDescription?: string;
            };
            const appName = (cfg.appName || 'Notes').trim();
            const appTagline = (cfg.appTagline || '').trim();
            const appDescription = (
              cfg.appDescription || 'A minimal, distraction-free notes and folder workspace.'
            ).trim();
            const title = appTagline ? `${appName} — ${appTagline}` : appName;
            const esc = (s: string) =>
              s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            return html
              .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`)
              .replace(
                /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
                `<meta name="description" content="${esc(appDescription)}" />`
              )
              .replace(
                /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
                `<meta property="og:title" content="${esc(title)}" />`
              )
              .replace(
                /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
                `<meta property="og:description" content="${esc(appDescription)}" />`
              );
          } catch {
            return html;
          }
        },
      },
      // Copies src/assets into dist/ so root-relative asset URLs resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // Disable HMR and file watching when DISABLE_HMR=true.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
