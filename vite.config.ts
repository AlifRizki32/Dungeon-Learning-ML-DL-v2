import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Strips legacy .woff and .ttf fallbacks from KaTeX CSS @font-face declarations,
 * keeping only modern .woff2 files (removes 40 legacy font assets / ~798 KB from dist/).
 */
function stripLegacyKatexFonts(): Plugin {
  return {
    name: 'strip-legacy-katex-fonts',
    enforce: 'pre',
    transform(code, id) {
      const cleanId = id.split('?')[0].replace(/\\/g, '/');
      if (!/\/node_modules\/katex\/dist\/katex(?:\.min)?\.css$/.test(cleanId)) {
        return null;
      }
      const transformed = code.replace(
        /,\s*url\([^)]*\.(?:woff|ttf)\)\s*format\(["'](?:woff|truetype)["']\)/gi,
        ''
      );
      if (transformed === code) return null;
      return { code: transformed, map: null };
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [stripLegacyKatexFonts(), react(), tailwindcss()],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 40,
              },
              {
                name: 'vendor-motion',
                test: /[\\/]node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-three',
                test: /[\\/]node_modules[\\/]three[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-katex',
                test: /[\\/]node_modules[\\/]katex[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR can be disabled via the DISABLE_HMR env var.
      // Disabling file watching when DISABLE_HMR is true saves CPU.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
