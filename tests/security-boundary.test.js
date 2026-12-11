import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = filename => readFileSync(path.join(root, filename), 'utf8');

test('as regras configuradas restringem acesso a perfis ativos e fecham coleções não previstas', () => {
  const rules = read('firestore.rules');
  const candidate = read('firestore.regras-em-teste.rules');
  const config = JSON.parse(read('firebase.json'));
  assert.equal(config.firestore.rules, 'firestore.rules');
  assert.equal(rules.replace(/^\/\/[^\n]*\n/, ''), candidate.replace(/^(?:\/\/[^\n]*\n)+/, ''));
  assert.match(rules, /function activeUser\(\)/);
  assert.match(rules, /function admin\(\)/);
  assert.match(rules, /profile\(\)\.ativo == true/);
  assert.match(rules, /profile\(\)\.perfil in \['admin', 'usuario'\]/);
  assert.match(rules, /data\.usuario\.matches\(/);
  assert.match(rules, /data\.emailInterno == data\.usuario/);
  assert.match(rules, /allow get: if signedIn\(\) && \(request\.auth\.uid == uid \|\| admin\(\)\)/);
  assert.match(rules, /request\.resource\.data\.origem != 'importacao' \|\| admin\(\)/);
  assert.match(rules, /match \/\{document=\*\*\}/);
  assert.match(rules, /allow read, write: if false;/);
  assert.doesNotMatch(rules, /allow\s+(?:read|write|create|update|delete)[^;]*if\s+true\s*;/);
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
  assert.match(login, /signInWithEmailAndPassword\(auth/);
  assert.match(login, /sendPasswordResetEmail\(auth/);
  assert.doesNotMatch(login, /createUserWithEmailAndPassword/);
  assert.match(login, /onAuthStateChanged\(auth/);
  assert.match(read('index.html'), /Nexus TI — Entrar/);
});

test('Auth state dirige consulta do perfil e bloqueia recursos até autorização explícita', () => {
  const login = read('src/components/CloudLoginPreview.jsx');
  const app = read('src/App.jsx');
  const storage = read('src/lib/storage.js');
  const access = read('src/lib/cloudAccess.js');
  assert.match(login, /onAuthStateChanged\(auth, authenticatedUser/);
  assert.match(login, /profileSession\.setUser\(authenticatedUser\)/);
  assert.match(login, /createCloudProfileSession/);
  assert.match(login, /if \(user\) \{\s*return \(\s*<App/);
  assert.match(login, /canImportBackup=\{isAdmin\}/);
  assert.match(login, /canManageUsers=\{isAdmin\}/);
  assert.match(access, /getDoc\(doc\(firestore, 'perfis', user\.uid\)\)/);
  assert.doesNotMatch(access, /getDocs|collection\(|documentId\(/);
  assert.match(app, /cloudUser && canImportBackup && backupImportPanel/);
  assert.match(app, /cloudBackupPanelForSettings/);
  assert.match(app, /canImportBackup=\{Boolean\(cloudUser && canImportBackup\)\}/);
  assert.match(app, /onCloudLogout/);
  assert.match(storage, /const database = bancoVazio\(\)/);
});

test('configuração Firebase Web vem do ambiente e Render publica a branch main com Node compatível', () => {
  const client = read('src/lib/firebaseClient.js');
  const blueprint = read('render.yaml');
  const envExample = read('.env.example');
  const packageJson = JSON.parse(read('package.json'));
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
  assert.match(blueprint, /key: NODE_VERSION\n\s+value: 24\.12\.0/);
  assert.equal(packageJson.engines.node, '>=24.12.0');
  assert.match(blueprint, /buildCommand: npm run build/);
  assert.match(blueprint, /runtime: static/);
  for (const key of [
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_STORAGE_BUCKET',
    'VITE_FIREBASE_MESSAGING_SENDER_ID',
    'VITE_FIREBASE_APP_ID',
  ]) {
    assert.ok(blueprint.includes(key), `Render deve declarar ${key}`);
  }
  assert.match(blueprint, /staticPublishPath: \.\/dist/);
  assert.match(blueprint, /sync: false/);
});

test('migração exige admin, upload de backup e confirmação explícita', () => {
  const login = read('src/components/CloudLoginPreview.jsx');
  const panel = read('src/components/CloudMigrationPanel.jsx');
  const migration = read('src/lib/firestoreMigration.js');
  assert.match(login, /const isAdmin = isCloudAdmin\(profileState\.profile\)/);
  assert.match(panel, /window\.confirm/);
  assert.match(panel, /disabled={!canImport/);
  assert.match(panel, /file\.text\(\)/);
  assert.match(migration, /isCloudAdmin\(profile\)/);
  assert.match(migration, /runTransaction/);
  assert.match(migration, /if \(existing\.exists\(\)\) return false/);
  assert.match(migration, /isCloudAdmin\(profile\)/);
});

test('criação de usuários é exclusiva do admin e preserva a sessão usando um app secundário', () => {
  const login = read('src/components/CloudLoginPreview.jsx');
  const app = read('src/App.jsx');
  const settings = read('src/pages/SettingsPage.jsx');
  const panel = read('src/components/CloudUserCreationPanel.jsx');
  const service = read('src/lib/cloudUserAdmin.js');
  const usernameAuth = read('src/lib/usernameAuth.js');
  const profileAccess = read('src/lib/cloudAccess.js');
  const styles = read('src/styles/app.css');
  assert.match(login, /lazy\(\(\) => import\('\.\/CloudUserCreationPanel\.jsx'\)\)/);
  assert.match(login, /canManageUsers=\{isAdmin\}/);
  assert.match(app, /canManageUsers=\{Boolean\(cloudUser && canManageUsers\)\}/);
  assert.match(settings, /canManageUsers && userCreationPanel/);
  assert.match(settings, /<h3 id="settings-users-title">Usuários<\/h3>/);
  assert.match(settings, /Criar usuário/);
  assert.doesNotMatch(app, /cloud-admin-action/);
  assert.match(panel, /new-user-name/);
  assert.match(panel, /new-user-username/);
  assert.doesNotMatch(panel, /type="email"|new-user-email/);
  assert.match(panel, /minLength=\{6\}/);
  assert.match(panel, /password !== passwordConfirmation/);
  assert.match(panel, /userCreationErrorMessage/);
  assert.match(panel, /Login: <strong>\{loginPreview\}<\/strong>/);
  assert.match(usernameAuth, /Falha de rede/);
  assert.match(service, /initializeApp\(firebaseApp\.options, appName\)/);
  assert.match(service, /getAuth\(secondaryApp\)/);
  assert.match(service, /createAdminUser\(name, username, password\)/);
  assert.match(
    service,
    /createUserWithEmailAndPassword\(\s*secondaryAuth,[\s\S]*profile\.emailInterno/,
  );
  assert.match(service, /setDoc\(doc\(firestore, 'perfis', createdUser\.uid\), profile\)/);
  assert.match(service, /prepareAdminUser\(name, username\)/);
  assert.match(service, /loadCloudProfile\(requester\)/);
  assert.match(service, /deleteApp\(secondaryApp\)/);
  assert.match(profileAccess, /getDoc\(doc\(firestore, 'perfis', user\.uid\)\)/);
  assert.doesNotMatch(profileAccess, /getDocs|collection\(|documentId\(/);
  assert.match(profileAccess, /isCloudAdmin\(profile\)/);
  assert.match(profileAccess, /profile\?\.ativo === true/);
  assert.match(login, /const isAdmin = isCloudAdmin\(profileState\.profile\)/);
  assert.match(login, /createCloudProfileSession/);
  assert.match(app, /cloudUser && cloudProfileStatus !== 'active-admin'/);
  assert.doesNotMatch(styles, /\.cloud-admin-action span\s*\{/);
});

test('telas secundárias e Firebase usam carregamento dividido sem elevar o limite do bundle', () => {
  const app = read('src/App.jsx');
  const login = read('src/components/CloudLoginPreview.jsx');
  const firebaseClient = read('src/lib/firebaseClient.js');
  const vite = read('vite.config.js');
  assert.match(app, /lazy\(\(\) => import\('\.\/pages\/SettingsPage'\)\)/);
  assert.match(app, /lazy\(\(\) => import\('\.\/pages\/MaintenancePage'\)\)/);
  assert.match(app, /<Suspense/);
  assert.match(login, /lazy\(\(\) => import\('\.\/CloudMigrationPanel\.jsx'\)\)/);
  assert.match(vite, /manualChunks/);
  assert.match(vite, /return 'firebase'/);
  assert.match(vite, /dedupe: \['@firebase\/app'\]/);
  assert.doesNotMatch(vite, /firebase-firestore|firebase-auth-app/);
  assert.match(vite, /react-vendor/);
  assert.match(firebaseClient, /initializeApp\(firebaseConfig\)/);
  assert.match(firebaseClient, /export function getFirebaseAuth\(\)[\s\S]*?getAuth\(firebaseApp\)/);
  assert.match(login, /onAuthStateChanged,[\s\S]*from '\.\.\/lib\/firebaseClient\.js'/);
  assert.match(login, /const auth = getFirebaseAuth\(\)/);
  assert.doesNotMatch(firebaseClient, /export const firebaseAuth = .*getAuth/);
  assert.doesNotMatch(login, /from 'firebase\/auth'/);
  assert.doesNotMatch(vite, /chunkSizeWarningLimit/);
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
