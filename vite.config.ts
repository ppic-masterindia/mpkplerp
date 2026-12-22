import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import {defineConfig, type Plugin} from 'vite';

const RUNTIME_PUBLIC_ASSETS = ['assets/aistudio/master_logo_red_text.png'];

function copyRuntimePublicAssets(): Plugin {
  return {
    name: 'copy-runtime-public-assets',
    apply: 'build',
    closeBundle() {
      const publicDir = path.resolve(import.meta.dirname, 'public');
      const outDir = path.resolve(import.meta.dirname, 'dist');
      for (const relPath of RUNTIME_PUBLIC_ASSETS) {
        const src = path.join(publicDir, relPath);
        const dest = path.join(outDir, relPath);
        if (!fs.existsSync(src)) continue;
        fs.mkdirSync(path.dirname(dest), {recursive: true});
        fs.copyFileSync(src, dest);
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), copyRuntimePublicAssets()],
    build: {
      copyPublicDir: false,
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
