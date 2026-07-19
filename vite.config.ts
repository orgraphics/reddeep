import { defineConfig } from 'vite';
import { resolve } from 'path';
import { copyFileSync, mkdirSync, existsSync, readdirSync } from 'fs';

function copyAssetsPlugin() {
  return {
    name: 'copy-assets',
    closeBundle() {
      const dist = resolve(__dirname, 'dist');
      if (!existsSync(dist)) mkdirSync(dist, { recursive: true });

      copyFileSync(resolve(__dirname, 'manifest.json'), resolve(dist, 'manifest.json'));

      const iconsDir = resolve(dist, 'src/icons');
      if (!existsSync(iconsDir)) mkdirSync(iconsDir, { recursive: true });
      const srcIcons = resolve(__dirname, 'src/icons');
      if (existsSync(srcIcons)) {
        for (const file of readdirSync(srcIcons)) {
          copyFileSync(resolve(srcIcons, file), resolve(iconsDir, file));
        }
      }
      console.log('Assets copied to dist/');
    },
  };
}

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'src/popup/popup.html'),
        floating: resolve(__dirname, 'src/floatingWindow/floating.html'),
      },
      output: {
        entryFileNames: 'src/[name]/[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
    target: 'es2020',
    minify: 'esbuild',
    modulePreload: false,
  },
  css: {
    postcss: resolve(__dirname, 'postcss.config.js'),
  },
  plugins: [copyAssetsPlugin()],
});
