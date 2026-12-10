import { useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { firebaseAuth } from '../lib/firebaseClient.js';
import { isCloudAdmin, loadCloudProfile } from '../lib/cloudAccess.js';
import './cloudLoginPreview.css';

export default function CloudLoginPreview() {
  const [user, setUser] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [profileState, setProfileState] = useState('idle');
  const [profileError, setProfileError] = useState('');
  const profileCheckId = useRef(0);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    const unsubscribe = onAuthStateChanged(firebaseAuth, async authenticatedUser => {
      if (!current) return;
      const checkId = ++profileCheckId.current;
      setUser(authenticatedUser);
      setProfile(null);
      setProfileError('');
      if (!authenticatedUser) {
        setProfileState('idle');
        return;
      }
      setProfileState('checking');
      try {
        const activeProfile = await loadCloudProfile(authenticatedUser);
        if (current && profileCheckId.current === checkId) {
          setProfile(activeProfile);
          setProfileState(activeProfile ? 'active' : 'missing');
        }
      } catch {
        if (current && profileCheckId.current === checkId) {
          setProfileState('error');
          setProfileError(
            'Não foi possível validar o perfil no Firestore. O acesso permanece bloqueado.',
          );
        }
      }
    });
    return () => {
      current = false;
      unsubscribe();
    };
  }, []);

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
            <p>Conta autenticada: {user.email}.</p>
            <div className="cloud-login-warning" role="status">
              {profileState === 'checking'
                ? 'Validando perfil e permissões… O acesso permanece bloqueado durante a verificação.'
                : profileState === 'error'
                  ? profileError
                  : profile
                    ? `Perfil validado como ${isCloudAdmin(profile) ? 'administrador' : 'usuário'}. O inventário ainda está bloqueado nesta versão.`
                    : 'A conta não possui um perfil ativo autorizado. Solicite ao administrador que valide seu perfil.'}
            </div>
            <p>
              Esta tela de acesso não abre a API legada. Firestore e regras continuam em fase de
              testes; nenhum dado institucional deve ser usado.
            </p>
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
