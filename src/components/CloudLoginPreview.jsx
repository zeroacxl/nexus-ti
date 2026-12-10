import { useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { firebaseAuth } from '../lib/firebaseClient.js';
import './cloudLoginPreview.css';

export default function CloudLoginPreview() {
  const [user, setUser] = useState(undefined);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => onAuthStateChanged(firebaseAuth, setUser), []);

  async function login(event) {
    event.preventDefault();
    setMessage('');
    setBusy(true);
    try {
      await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      setPassword('');
    } catch {
      setMessage('Não foi possível entrar. Confira as credenciais e a configuração do Firebase.');
    } finally {
      setBusy(false);
    }
  }

  async function recoverPassword() {
    if (!email.trim()) {
      setMessage('Informe seu e-mail para solicitar a recuperação de senha.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(firebaseAuth, email.trim());
      setMessage('Se a conta estiver disponível, consulte seu e-mail para recuperar a senha.');
    } catch {
      setMessage('Não foi possível solicitar a recuperação. Tente novamente mais tarde.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="cloud-login-background">
      <section className="cloud-login-card">
        <div className="cloud-login-logo">N</div>
        <div className="cloud-login-eyebrow">NEXUS TI · ACESSO À NUVEM</div>
        <h1>{user ? 'Conta autenticada' : 'Bem-vindo de volta'}</h1>
        {user === undefined ? (
          <p>Verificando acesso…</p>
        ) : user ? (
          <>
            <p>Conectado como {user.email}.</p>
            <div className="cloud-login-warning" role="status">
              Esta é uma prévia de autenticação. O acesso ao sistema permanece bloqueado até que as
              permissões e a proteção dos dados sejam concluídas e testadas.
            </div>
            <button className="cloud-login-button" onClick={() => signOut(firebaseAuth)}>
              Sair
            </button>
          </>
        ) : (
          <>
            <p>Entre com o e-mail e a senha cadastrados pelo administrador.</p>
            <form onSubmit={login}>
              <label htmlFor="cloud-email">E-mail</label>
              <input
                id="cloud-email"
                type="email"
                value={email}
                onChange={event => setEmail(event.target.value)}
                autoComplete="username"
                required
              />
              <label htmlFor="cloud-password">Senha</label>
              <input
                id="cloud-password"
                type="password"
                value={password}
                onChange={event => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
              {message && (
                <div className="cloud-login-error" role="alert">
                  {message}
                </div>
              )}
              <button className="cloud-login-button" disabled={busy} type="submit">
                {busy ? 'Entrando…' : 'Entrar'}
              </button>
            </form>
            <button
              type="button"
              className="cloud-login-recover"
              disabled={busy}
              onClick={recoverPassword}
            >
              Esqueci minha senha
            </button>
            <small>Não tem uma conta? Solicite acesso ao administrador.</small>
          </>
        )}
        <footer>PRÉVIA DE TESTE · NÃO UTILIZE DADOS INSTITUCIONAIS</footer>
      </section>
    </main>
  );
}
