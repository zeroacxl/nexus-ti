import { useState } from 'react';
import { createAdminUser } from '../lib/cloudUserAdmin.js';

function creationErrorMessage(error) {
  switch (error?.code) {
    case 'auth/email-already-in-use':
      return 'Este e-mail já está cadastrado no Firebase Authentication.';
    case 'auth/weak-password':
      return 'A senha precisa ter ao menos seis caracteres.';
    case 'auth/invalid-email':
      return 'Informe um endereço de e-mail válido.';
    case 'auth/network-request-failed':
    case 'firestore/unavailable':
    case 'unavailable':
      return 'Falha de rede ao criar o usuário. Verifique a conexão e tente novamente.';
    case 'permission-denied':
    case 'firestore/permission-denied':
      return 'Somente um administrador ativo pode criar usuários, e as regras do Firestore precisam permitir a criação do perfil.';
    case 'admin/profile-create-failed':
      return error.message;
    case 'auth/unauthenticated':
      return 'Sua sessão expirou. Entre novamente como administrador.';
    default:
      return error?.message || 'Não foi possível criar o usuário. Tente novamente.';
  }
}

export default function CloudUserCreationPanel() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (password.length < 6) {
      setError('A senha precisa ter ao menos seis caracteres.');
      return;
    }
    if (password !== passwordConfirmation) {
      setError('A confirmação da senha não corresponde.');
      return;
    }

    setBusy(true);
    try {
      const created = await createAdminUser(email, password);
      setSuccess(`Usuário administrador ${created.email} criado com sucesso.`);
      setEmail('');
      setPassword('');
      setPasswordConfirmation('');
    } catch (cause) {
      setError(creationErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cloud-user-creation-panel" aria-labelledby="cloud-user-creation-title">
      <h2 id="cloud-user-creation-title">Criar usuário administrador</h2>
      <p>O novo usuário receberá o perfil administrador ativo no Firestore.</p>
      <form onSubmit={submit}>
        <label htmlFor="new-user-email">E-mail</label>
        <input
          id="new-user-email"
          type="email"
          value={email}
          onChange={event => setEmail(event.target.value)}
          autoComplete="email"
          onInvalid={event => {
            event.preventDefault();
            setError('Informe um endereço de e-mail válido.');
          }}
          required
        />
        <label htmlFor="new-user-password">Senha (mínimo de 6 caracteres)</label>
        <input
          id="new-user-password"
          type="password"
          value={password}
          onChange={event => setPassword(event.target.value)}
          autoComplete="new-password"
          minLength={6}
          required
        />
        <label htmlFor="new-user-password-confirmation">Confirmar senha</label>
        <input
          id="new-user-password-confirmation"
          type="password"
          value={passwordConfirmation}
          onChange={event => setPasswordConfirmation(event.target.value)}
          autoComplete="new-password"
          minLength={6}
          required
        />
        {error && (
          <div className="cloud-login-error" role="alert">
            {error}
          </div>
        )}
        {success && (
          <div className="cloud-migration-success" role="status">
            {success}
          </div>
        )}
        <button className="cloud-login-button" disabled={busy} type="submit">
          {busy ? 'Criando usuário…' : 'Criar usuário'}
        </button>
      </form>
    </section>
  );
}
