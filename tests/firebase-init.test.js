import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import test from 'node:test';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';

test('Firebase app initialization precedes lazy Auth creation with one canonical app module', async t => {
  process.env.VITE_FIREBASE_API_KEY = 'preview-fake';
  process.env.VITE_FIREBASE_AUTH_DOMAIN = 'preview.invalid';
  process.env.VITE_FIREBASE_PROJECT_ID = 'preview-fake';
  process.env.VITE_FIREBASE_STORAGE_BUCKET = 'preview.invalid';
  process.env.VITE_FIREBASE_MESSAGING_SENDER_ID = '123456789';
  process.env.VITE_FIREBASE_APP_ID = '1:123456789:web:previewfake';

  const server = await createServer({
    configFile: './vite.config.js',
    server: { middlewareMode: true },
    ssr: { noExternal: ['firebase', '@firebase'] },
    appType: 'custom',
  });
  t.after(() => server.close());

  const firebaseClientSource = readFileSync(
    new URL('../src/lib/firebaseClient.js', import.meta.url),
    'utf8',
  );
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(packageJson.overrides['@firebase/app'], '0.16.7');
  assert.match(firebaseClientSource, /from ['"]firebase\/app['"]/);
  assert.doesNotMatch(firebaseClientSource, /from ['"]@firebase\/app['"]/);

  const firebaseClient = await server.ssrLoadModule('/src/lib/firebaseClient.js');
  assert.equal(firebaseClient.firebaseConfigured, true);
  assert.ok(firebaseClient.firebaseApp, 'Firebase app is initialized when the client module loads');
  assert.doesNotThrow(() => firebaseClient.getFirebaseAuth());
  assert.ok(firebaseClient.getFirebaseAuth(), 'Auth is created lazily after app initialization');

  const { default: CloudLoginPreview } = await server.ssrLoadModule(
    '/src/components/CloudLoginPreview.jsx',
  );
  const html = renderToString(React.createElement(CloudLoginPreview));
  assert.match(html, /Entrar no Nexus TI/);

  const { default: App } = await server.ssrLoadModule('/src/App.jsx');
  const { default: SettingsPage } = await server.ssrLoadModule('/src/pages/SettingsPage.jsx');
  const { default: CloudUserCreationPanel } = await server.ssrLoadModule(
    '/src/components/CloudUserCreationPanel.jsx',
  );
  const createUserForm = renderToString(React.createElement(CloudUserCreationPanel));
  assert.match(createUserForm, /new-user-name/);
  assert.match(createUserForm, /new-user-username/);
  assert.doesNotMatch(createUserForm, /type="email"/);
  assert.match(createUserForm, /new-user-password/);
  assert.match(createUserForm, /new-user-password-confirmation/);
  const previousWindow = globalThis.window;
  const previousLocalStorage = globalThis.localStorage;
  globalThis.window = {
    matchMedia: () => ({ matches: false }),
    navigator: { standalone: false },
  };
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  try {
    const dashboard = renderToString(
      React.createElement(App, {
        cloudUser: { uid: 'preview-user', email: 'preview@example.invalid' },
        canImportBackup: true,
        backupImportPanel: React.createElement('div', null, 'Cloud backup import'),
        canManageUsers: true,
        userCreationPanel: React.createElement('div', null, 'Create user form'),
      }),
    );
    assert.match(dashboard, /Contagem de ativos/);
    assert.match(dashboard, /Planilha de ativos/);
    assert.match(dashboard, /Nenhum ativo encontrado/);
    assert.doesNotMatch(dashboard, /Cloud backup import/);
    assert.doesNotMatch(dashboard, /Create user form/);
    assert.doesNotMatch(dashboard, /Entrar no Nexus TI/);

    const settings = renderToString(
      React.createElement(SettingsPage, {
        db: {
          config: { orgao: '', setor: '', cidade: '', responsavelTI: '', locais: [] },
          contagens: {},
        },
        setDb: () => {},
        month: '2026-12',
        onBackup: () => {},
        onImport: () => {},
        onDemo: () => {},
        onResetSector: () => {},
        onResetAll: () => {},
        onResetTermSequence: () => {},
        onConfirm: () => {},
        onInstallApp: () => {},
        appInstalled: true,
        canManageUsers: true,
        userCreationPanel: React.createElement('div', null, 'Create user form'),
        cloudMode: true,
        canImportBackup: true,
        backupImportPanel: React.createElement('div', null, 'Cloud backup import'),
      }),
    );
    assert.match(settings, /Usuários/);
    assert.match(settings, /Criar usuário/);
    assert.match(settings, /Backup \/ Importação para Firebase/);
    assert.match(settings, /Cloud backup import/);
    assert.doesNotMatch(settings, /Restaurar banco JSON/);
    assert.doesNotMatch(settings, /Create user form/);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousLocalStorage;
  }
});
