import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createCloudProfileSession,
  describeProfileState,
  profileErrorState,
  profileStateFromDocument,
  unauthenticatedProfileState,
} from '../src/lib/cloudProfileState.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const user = { uid: 'user-123', email: 'real@example.test' };

test('perfil exige papel permitido e ativo booleano estrito', () => {
  assert.equal(profileStateFromDocument(user, false, null, 'nexus-project').status, 'missing');
  assert.equal(
    profileStateFromDocument(user, true, { perfil: 'admin', ativo: 1 }, 'nexus-project').status,
    'inactive',
  );
  assert.equal(
    profileStateFromDocument(user, true, { perfil: 'owner', ativo: true }, 'nexus-project').status,
    'invalid-role',
  );
  const admin = profileStateFromDocument(
    user,
    true,
    { perfil: 'admin', ativo: true, nome: 'Admin' },
    'nexus-project',
  );
  assert.equal(admin.status, 'active-admin');
  assert.deepEqual(admin.profile, {
    uid: 'user-123',
    email: 'real@example.test',
    nome: 'Admin',
    perfil: 'admin',
    ativo: true,
  });
  assert.equal(
    profileStateFromDocument(user, true, { perfil: 'usuario', ativo: true }, 'nexus-project')
      .status,
    'active-user',
  );
});

test('erros preservam código e mensagem reais e contexto de diagnóstico', () => {
  const denied = profileErrorState(
    user,
    Object.assign(new Error('Cloud Firestore access denied by policy'), {
      code: 'permission-denied',
    }),
    'nexus-project',
  );
  assert.equal(denied.status, 'permission-denied');
  const description = describeProfileState(denied);
  for (const actualDetail of [
    'user-123',
    'real@example.test',
    'perfis/user-123',
    'nexus-project',
    'permission-denied',
    'Cloud Firestore access denied by policy',
  ])
    assert.ok(description.includes(actualDetail), `missing diagnostic detail: ${actualDetail}`);
  assert.equal(
    profileErrorState(user, { code: 'unavailable', message: 'offline' }, 'p').status,
    'network-error',
  );
  assert.equal(
    profileErrorState(user, { code: 'internal', message: 'bad' }, 'p').status,
    'firestore-error',
  );
  assert.equal(unauthenticatedProfileState('p').status, 'unauthenticated');
});

test('respostas antigas de outra conta ou anterior ao logout não atualizam o estado', async () => {
  let currentUser = user;
  const nextUser = { uid: 'user-456', email: 'next@example.test' };
  let resolveOldRead;
  const emitted = [];
  let unsubscribed = 0;
  const session = createCloudProfileSession({
    getCurrentUser: () => currentUser,
    readProfile: candidate => {
      if (candidate.uid === user.uid) {
        return Promise.resolve({
          status: 'active-user',
          profile: { perfil: 'usuario', ativo: true },
        });
      }
      return new Promise(resolve => {
        resolveOldRead = resolve;
      });
    },
    subscribeProfile: () => () => {
      unsubscribed += 1;
    },
    onState: state => emitted.push(state),
    projectId: 'nexus-project',
  });

  session.setUser(user);
  await new Promise(resolve => setImmediate(resolve));
  currentUser = nextUser;
  session.setUser(nextUser);
  await Promise.resolve();
  currentUser = null;
  session.setUser(null);
  resolveOldRead({ status: 'active-admin', profile: { perfil: 'admin', ativo: true } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(emitted.at(-1).status, 'unauthenticated');
  assert.equal(
    emitted.some(state => state.status === 'active-admin'),
    false,
  );
  assert.ok(unsubscribed >= 1);
  session.dispose();
});

test('perfil é obtido somente por getDoc no UID autenticado e cloud não consulta pasta local', () => {
  const access = read('src/lib/cloudAccess.js');
  const settings = read('src/pages/SettingsPage.jsx');
  assert.match(access, /getDoc\(doc\(firestore, 'perfis', user\.uid\)\)/);
  assert.doesNotMatch(access, /getDocs|collection\(|documentId\(/);
  assert.match(settings, /if \(cloudMode\)/);
  assert.match(settings, /Disponível somente na instalação local/);
});
