import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  if (mode === 'local-legacy' && process.env.RENDER) {
    throw new Error('O build da aplicação legada é somente local e não pode ser gerado no Render.');
  }

  const root = path.dirname(fileURLToPath(import.meta.url));
  const manualChunks = id => {
    const moduleId = id.split(path.sep).join('/');
    if (!moduleId.includes('/node_modules/')) return undefined;

    if (moduleId.includes('/node_modules/@firebase/firestore')) return 'firebase-firestore';
    if (moduleId.includes('/node_modules/@firebase/auth')) return 'firebase-auth';
    if (moduleId.includes('/node_modules/@firebase/')) return 'firebase-core';
    if (moduleId.includes('/node_modules/firebase/auth/')) return 'firebase-auth';
    if (moduleId.includes('/node_modules/firebase/firestore/')) return 'firebase-firestore';
    if (moduleId.includes('/node_modules/firebase/')) return 'firebase-core';
    if (
      moduleId.includes('/node_modules/react/') ||
      moduleId.includes('/node_modules/react-dom/') ||
      moduleId.includes('/node_modules/scheduler/')
    ) {
      return 'react-vendor';
    }
    return 'vendor';
  };

  return {
    plugins: [react()],
    server: { host: '0.0.0.0', allowedHosts: true },
    // O build padrão publica somente a tela de acesso. A aplicação legada é um
    // build separado, explicitamente local, e nunca é incluída no artefato cloud.
    build: {
      rollupOptions: {
        input: {
          index: path.resolve(root, mode === 'local-legacy' ? 'local.html' : 'index.html'),
        },
        output: { manualChunks },
      },
    },
  };
});
