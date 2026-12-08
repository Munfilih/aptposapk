import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const standaloneDir = path.resolve(__dirname, 'src/standalone');

export default defineConfig(() => {
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    define: {
      'process.env': JSON.stringify({
        POS_DATA_DIR: '/data',
        NODE_ENV: 'production',
      }),
      'process.cwd': '(() => "/")',
    },
    resolve: {
      alias: [
        { find: '@', replacement: __dirname },
        { find: /^fs$/, replacement: path.join(standaloneDir, 'fsShim.ts') },
        { find: /^node:fs$/, replacement: path.join(standaloneDir, 'fsShim.ts') },
        { find: /^path$/, replacement: path.join(standaloneDir, 'pathShim.ts') },
        { find: /^node:path$/, replacement: path.join(standaloneDir, 'pathShim.ts') },
        { find: /^node:crypto$/, replacement: path.join(standaloneDir, 'cryptoZlibShim.ts') },
        { find: /^crypto$/, replacement: path.join(standaloneDir, 'cryptoZlibShim.ts') },
        { find: /^node:zlib$/, replacement: path.join(standaloneDir, 'cryptoZlibShim.ts') },
        { find: /^zlib$/, replacement: path.join(standaloneDir, 'cryptoZlibShim.ts') },
        {
          find: /.*\/sqliteAdapter(?:\.ts)?$/,
          replacement: path.join(standaloneDir, 'sqliteAdapterBrowser.ts'),
        },
        {
          find: /.*\/systemIdentity(?:\.ts)?$/,
          replacement: path.join(standaloneDir, 'systemIdentityBrowser.ts'),
        },
      ],
    },
    optimizeDeps: {
      include: ['sql.js', 'fflate', 'buffer'],
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : { ignored: ['**/release/**'] },
    },
  };
});
