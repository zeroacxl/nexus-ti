import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { requestApiJson } from '../src/lib/apiClient.js';

function response({ ok = true, status = 200, contentType = 'application/json', data = {} } = {}) {
  let parsed = false;
  return {
    ok,
    status,
    headers: { get: () => contentType },
    json: async () => {
      parsed = true;
      return data;
    },
    wasParsed: () => parsed,
  };
}

test('recusa resposta HTML sem chamar JSON.parse', async () => {
  const previousFetch = globalThis.fetch;
  const html = response({ contentType: 'text/html' });
  globalThis.fetch = async () => html;
  try {
    await assert.rejects(requestApiJson('/api/v1/storage'), /não JSON/i);
    assert.equal(html.wasParsed(), false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('recusa status indisponível antes de tentar analisar a resposta', async () => {
  const previousFetch = globalThis.fetch;
  const unavailable = response({ ok: false, status: 503 });
  globalThis.fetch = async () => unavailable;
  try {
    await assert.rejects(requestApiJson('/api/v1/ready'), error => error.status === 503);
    assert.equal(unavailable.wasParsed(), false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('Ajustes e Saúde usam o leitor seguro de resposta JSON', () => {
  const settings = readFileSync(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8');
  const health = readFileSync(new URL('../src/pages/HealthPage.jsx', import.meta.url), 'utf8');
  assert.match(settings, /requestApiJson\('\/api\/v1\/storage'/);
  assert.match(settings, /requestApiJson\(`\/api\/v1\/storage\/browse/);
  assert.doesNotMatch(settings, /response\.json\(\)/);
  assert.match(health, /requestApiJson\('\/api\/v1\/ready'/);
  assert.match(health, /requestApiJson\('\/api\/v1\/metrics'/);
  assert.match(health, /requestApiJson\('\/api\/v1\/access-clients'/);
});

test('produção evita /api/v1/db e o listener Firestore cai para getDocs', () => {
  const storage = readFileSync(new URL('../src/lib/storage.js', import.meta.url), 'utf8');
  const recovery = readFileSync(
    new URL('../src/components/ErrorBoundary.jsx', import.meta.url),
    'utf8',
  );
  const access = readFileSync(new URL('../src/lib/cloudAccess.js', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(storage, /if \(import\.meta\.env\.PROD\) return false/);
  assert.match(storage, /if \(import\.meta\.env\.PROD\) return null/);
  assert.match(recovery, /if \(!import\.meta\.env\.PROD\)/);
  assert.match(access, /getDoc\(doc\(firestore, 'perfis', user\.uid\)\)/);
  assert.match(access, /onSnapshot\([\s\S]*fallbackToSingleRead/);
  assert.match(access, /await getDocs\(profileQuery\(user\.uid\)\)/);
  assert.match(access, /const fallbackToSingleRead = async listenerError/);
  assert.match(app, /setForm\(\{ \.\.\.emptyForm, local: location \}\)/);
});

test('Ajustes mantém a pasta explicitamente indisponível quando a API falha', () => {
  const settings = readFileSync(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8');
  assert.match(settings, /Pasta indisponível \(servidor sem resposta\)/);
  assert.match(settings, /Não foi possível consultar a pasta do servidor/);
});
