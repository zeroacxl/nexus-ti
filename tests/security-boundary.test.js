import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = filename => readFileSync(path.join(root, filename), 'utf8');

function assertDenyAllRules(filename) {
  const rules = read(filename);
  assert.match(rules, /match \/\{document=\*\*\}/);
  assert.match(rules, /allow read, write: if false;/);
  assert.doesNotMatch(rules, /allow\s+(?:read|write|create|update|delete)[^;]*if\s+true\s*;/);
}

test('as regras realmente configuradas para produção continuam negando tudo', () => {
  assertDenyAllRules('firestore.rules');
  const config = JSON.parse(read('firebase.json'));
  assert.equal(config.firestore.rules, 'firestore.rules');
});

test('as regras candidatas exigem perfil ativo e fecham coleções não previstas', () => {
  const candidate = read('firestore.regras-em-teste.rules');
  assert.match(candidate, /function activeUser\(\)/);
  assert.match(candidate, /function admin\(\)/);
  assert.match(candidate, /profile\(\)\.ativo == true/);
  assert.match(candidate, /request\.auth\.uid != uid/);
  assert.match(candidate, /request\.resource\.data\.origem != 'importacao' \|\| admin\(\)/);
  assert.match(candidate, /match \/\{document=\*\*\}/);
  assert.match(candidate, /allow read, write: if false;/);
  assert.match(read('tests/firestore-rules.test.js'), /initializeTestEnvironment/);
});

test('o build padrão não inclui a aplicação legada', () => {
  const html = read('index.html');
  const preview = read('src/cloud-preview.jsx');
  const viteConfig = read('vite.config.js');
  const server = read('backend/server.js');
  assert.match(html, /src\/cloud-preview\.jsx/);
  assert.doesNotMatch(html, /src\/main\.jsx/);
  assert.match(preview, /CloudLoginPreview/);
  assert.doesNotMatch(preview, /from ['"].*App/);
  assert.match(viteConfig, /mode === 'local-legacy' \? 'local\.html' : 'index\.html'/);
  assert.match(viteConfig, /mode === 'local-legacy' && process\.env\.RENDER/);
  assert.match(server, /config\.LOCAL_APP \? '\/local\.html' : '\/index\.html'/);
});

test('a tela usa Firebase Auth para entrar e recuperar senha, sem cadastro client-side', () => {
  const login = read('src/components/CloudLoginPreview.jsx');
  assert.match(login, /signInWithEmailAndPassword\(firebaseAuth/);
  assert.match(login, /sendPasswordResetEmail\(firebaseAuth/);
  assert.doesNotMatch(login, /createUserWithEmailAndPassword/);
  assert.match(login, /onAuthStateChanged\(firebaseAuth/);
  assert.match(read('index.html'), /Nexus TI — Entrar/);
});

test('configuração Firebase Web vem do ambiente e Render publica a branch main', () => {
  const client = read('src/lib/firebaseClient.js');
  const blueprint = read('render.yaml');
  const envExample = read('.env.example');
  for (const key of [
    'API_KEY',
    'AUTH_DOMAIN',
    'PROJECT_ID',
    'STORAGE_BUCKET',
    'MESSAGING_SENDER_ID',
    'APP_ID',
  ]) {
    assert.ok(client.includes(`VITE_FIREBASE_${key}`));
    assert.ok(blueprint.includes(`VITE_FIREBASE_${key}`));
    assert.ok(envExample.includes(`VITE_FIREBASE_${key}`));
  }
  assert.doesNotMatch(client, /AIza[0-9A-Za-z_-]{20,}/);
  assert.match(blueprint, /branch: main/);
  assert.match(blueprint, /buildCommand: npm install && npm run build/);
  assert.match(blueprint, /staticPublishPath: \.\/dist/);
  assert.match(blueprint, /sync: false/);
});

test('migração exige admin, upload de backup e confirmação explícita', () => {
  const login = read('src/components/CloudLoginPreview.jsx');
  const panel = read('src/components/CloudMigrationPanel.jsx');
  const migration = read('src/lib/firestoreMigration.js');
  assert.match(login, /profileState === 'active' && isCloudAdmin\(profile\)/);
  assert.match(panel, /window\.confirm/);
  assert.match(panel, /file\.text\(\)/);
  assert.match(migration, /isCloudAdmin\(profile\)/);
  assert.match(migration, /runTransaction/);
  assert.match(migration, /if \(existing\.exists\(\)\) return false/);
  assert.match(migration, /isCloudAdmin\(profile\)/);
});

test('a política CSP permite apenas os endpoints necessários do Firebase Auth/Firestore', () => {
  const headers = read('backend/security.js');
  for (const host of [
    'identitytoolkit.googleapis.com',
    'securetoken.googleapis.com',
    'firebaseinstallations.googleapis.com',
    'firestore.googleapis.com',
    'nexus-ti-830a2.firebaseapp.com',
  ]) {
    assert.ok(headers.includes(host), `CSP deve incluir ${host}`);
  }
  assert.match(headers, /frame-src 'self' https:\/\/nexus-ti-830a2\.firebaseapp\.com/);
});

test('o servidor legado encerra antes de iniciar em Render ou produção', () => {
  for (const environment of [{ RENDER: 'true' }, { NODE_ENV: 'production' }]) {
    const result = spawnSync(process.execPath, ['backend/server.js'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 5000,
      env: { ...process.env, ...environment },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /API legada não está autorizada/);
  }
});

test('PDFs não têm rota de envio/armazenamento no servidor', () => {
  const server = read('backend/server.js');
  const termPage = read('src/pages/TermPage.jsx');
  const maintenancePage = read('src/pages/MaintenancePage.jsx');
  assert.doesNotMatch(server, /\/api\/v1\/storage\/document/);
  assert.doesNotMatch(server, /saveDocument/);
  assert.doesNotMatch(termPage, /storeDocument/);
  assert.doesNotMatch(maintenancePage, /storeDocument/);
  assert.match(termPage, /PDF baixado somente neste aparelho/);
  assert.match(maintenancePage, /PDF baixado somente neste aparelho/);
});
