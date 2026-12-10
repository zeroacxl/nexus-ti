import assert from 'node:assert/strict';
import test from 'node:test';
import {
  loginErrorMessage,
  recoveryErrorMessage,
  recoverySuccessMessage,
} from '../src/lib/authFeedback.js';

test('falhas de credencial não revelam se um e-mail possui conta', () => {
  const unknownUser = loginErrorMessage({ code: 'auth/user-not-found' });
  const wrongPassword = loginErrorMessage({ code: 'auth/wrong-password' });
  const invalidCredential = loginErrorMessage({ code: 'auth/invalid-credential' });

  assert.equal(unknownUser, wrongPassword);
  assert.equal(wrongPassword, invalidCredential);
});

test('recuperação não revela se a conta existe', () => {
  assert.equal(recoveryErrorMessage({ code: 'auth/user-not-found' }), recoverySuccessMessage());
  assert.equal(recoveryErrorMessage({ code: 'auth/invalid-email' }), recoverySuccessMessage());
});

test('falhas de conexão e configuração recebem instruções seguras', () => {
  assert.match(loginErrorMessage({ code: 'auth/network-request-failed' }), /conexão/);
  assert.match(
    loginErrorMessage({ code: 'auth/unauthorized-domain' }),
    /autorizado no Firebase Authentication/,
  );
  assert.match(
    loginErrorMessage({ code: 'auth/operation-not-allowed' }),
    /e-mail e senha não está habilitado/,
  );
  assert.match(
    loginErrorMessage({ code: 'auth/invalid-api-key' }),
    /configuração web.*projeto Firebase/,
  );
});
