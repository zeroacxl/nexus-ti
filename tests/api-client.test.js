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
