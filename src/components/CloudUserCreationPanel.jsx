import { useState } from 'react';
import { createAdminUser } from '../lib/cloudUserAdmin.js';
import { normalizeUsername, userCreationErrorMessage } from '../lib/usernameAuth.js';

export default function CloudUserCreationPanel() {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  let loginPreview = '';
  try {
    if (username) loginPreview = normalizeUsername(username);
  } catch {
    loginPreview = '';
  }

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
      const created = await createAdminUser(name, username, password);
      setSuccess(`Administrador ${created.nome} criado. Login: ${created.usuario}`);
      setName('');
      setUsername('');
      setPassword('');
      setPasswordConfirmation('');
    } catch (cause) {
      setError(userCreationErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cloud-user-creation-panel" aria-labelledby="cloud-user-creation-title">
      <h2 id="cloud-user-creation-title">Criar usuário administrador</h2>
      <p>O novo usuário receberá o perfil administrador ativo no Firestore.</p>
      <form onSubmit={submit}>
        <label htmlFor="new-user-name">Nome</label>
        <input
          id="new-user-name"
          type="text"
          value={name}
          onChange={event => setName(event.target.value)}
          autoComplete="name"
          maxLength={100}
          required
        />
        <label htmlFor="new-user-username">Usuário</label>
        <input
          id="new-user-username"
          type="text"
          value={username}
          onChange={event => setUsername(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <small>Use letras, números, ponto, hífen ou sublinhado.</small>
        {loginPreview && (
          <div className="cloud-user-login-preview" role="status">
            Login: <strong>{loginPreview}</strong>
          </div>
        )}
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
