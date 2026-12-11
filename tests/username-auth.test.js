import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  normalizeUsername,
  prepareAdminUser,
  resolveAuthLoginEmail,
  userCreationErrorMessage,
} from '../src/lib/usernameAuth.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('login com e-mail real é preservado e não recebe domínio interno', () => {
  assert.equal(resolveAuthLoginEmail('felipsa2@gmail.com'), 'felipsa2@gmail.com');
  assert.equal(resolveAuthLoginEmail('Admin.Real@Example.com'), 'Admin.Real@Example.com');
});

test('login somente com nome de usuário usa domínio interno após normalização', () => {
  assert.equal(resolveAuthLoginEmail('douglas.monteiro'), 'douglas.monteiro@nexusti.local');
  assert.equal(resolveAuthLoginEmail('  Dóuglas . Monteiro  '), 'douglas.monteiro@nexusti.local');
  const login = read('../src/components/CloudLoginPreview.jsx');
  assert.match(login, /resolveAuthLoginEmail\(loginIdentifier\)/);
  assert.match(login, /signInWithEmailAndPassword\(auth, authEmail, password\)/);
});

test('criação não requer e-mail e produz perfil admin ativo com campos internos', () => {
  const profile = prepareAdminUser('  Douglas   Monteiro ', '  DÓUGLAS.Monteiro  ');
  assert.deepEqual(profile, {
    nome: 'Douglas Monteiro',
    usuario: 'douglas.monteiro',
    emailInterno: 'douglas.monteiro@nexusti.local',
    perfil: 'admin',
    ativo: true,
  });
  const panel = read('../src/components/CloudUserCreationPanel.jsx');
  const service = read('../src/lib/cloudUserAdmin.js');
  assert.match(panel, /new-user-name/);
  assert.match(panel, /new-user-username/);
  assert.doesNotMatch(panel, /new-user-email|type="email"/);
  assert.match(service, /createAdminUser\(name, username, password\)/);
  assert.match(service, /profile\.emailInterno/);
  assert.match(service, /setDoc\(doc\(firestore, 'perfis', createdUser\.uid\), profile\)/);
});

test('usuários com maiúsculas, espaços e acentos são normalizados; símbolos inválidos são rejeitados', () => {
  assert.equal(normalizeUsername('  DÓUGLAS . Monteiro  '), 'douglas.monteiro');
  assert.equal(normalizeUsername('Ana_Silva-2'), 'ana_silva-2');
  assert.throws(() => normalizeUsername('nome@externo.com'), { code: 'username/invalid' });
  assert.throws(() => normalizeUsername('nome!usuario'), { code: 'username/invalid' });
});

test('nome de usuário duplicado recebe mensagem clara em português', () => {
  assert.match(
    userCreationErrorMessage({ code: 'auth/email-already-in-use' }),
    /nome de usuário já está cadastrado/i,
  );
});
