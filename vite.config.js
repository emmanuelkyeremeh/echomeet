import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const resolvePath = (p) => path.resolve(__dirname, p);

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
  ],
  resolve: {
    alias: {
      '@': resolvePath('src'),
      '@components': resolvePath('src/components'),
      '@pages': resolvePath('src/pages'),
      '@hooks': resolvePath('src/hooks'),
      '@utils': resolvePath('src/utils'),
      '@services': resolvePath('src/services'),
      '@db': resolvePath('db'),
      '@shared': resolvePath('shared'),
    },
  },
  optimizeDeps: {
    exclude: ['@xenova/transformers'],
    include: ['onnxruntime-web'],
  },
  build: {
    commonjsOptions: {
      ignore: ['@xenova/transformers'],
    },
    rollupOptions: {
      external: [],
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  define: {
    __DEV__: mode !== 'production',
  },
}));
