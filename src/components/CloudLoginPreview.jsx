import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  firebaseConfigured,
  getFirebaseAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from '../lib/firebaseClient.js';
import { isCloudAdmin, loadCloudProfile } from '../lib/cloudAccess.js';
const CloudMigrationPanel = lazy(() => import('./CloudMigrationPanel.jsx'));
import {
  loginErrorMessage,
  recoveryErrorMessage,
  recoverySuccessMessage,
} from '../lib/authFeedback.js';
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
    const auth = getFirebaseAuth();
    if (!firebaseConfigured || !auth) {
      setUser(null);
      return undefined;
    }
    let current = true;
    const unsubscribe = onAuthStateChanged(auth, async authenticatedUser => {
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
    const auth = getFirebaseAuth();
    if (!auth) {
      setMessage(
        'A configuração Firebase Web está ausente. Contate o responsável pela implantação.',
      );
      return;
    }
    setMessage('');
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword('');
    } catch (error) {
      setMessage(loginErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function recoverPassword() {
    const auth = getFirebaseAuth();
    if (!auth) {
      setMessage(
        'A configuração Firebase Web está ausente. Contate o responsável pela implantação.',
      );
      return;
    }
    if (!email.trim()) {
      setMessage('Informe seu e-mail para solicitar a recuperação de senha.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setMessage(recoverySuccessMessage());
    } catch (error) {
      setMessage(recoveryErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    const auth = getFirebaseAuth();
    if (!auth) return;
    setBusy(true);
    setMessage('');
    try {
      await signOut(auth);
    } catch {
      setMessage('Não foi possível encerrar a sessão agora. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="cloud-login-background">
      <section className="cloud-login-card">
        <div className="cloud-login-logo">N</div>
        <div className="cloud-login-eyebrow">NEXUS TI · AUTENTICAÇÃO FIREBASE</div>
        {!firebaseConfigured && (
          <div className="cloud-login-warning" role="alert">
            Configuração Firebase Web não definida. O serviço de hospedagem deve receber as
            variáveis VITE_FIREBASE_* antes do build.
          </div>
        )}
        <h1>{user ? 'Autenticação confirmada' : 'Entrar no Nexus TI'}</h1>
        {user === undefined ? (
          <p>Verificando acesso…</p>
        ) : user ? (
          <>
            <p>Firebase confirmou a autenticação de {user.email}.</p>
            <div className="cloud-login-warning" role="status">
              {profileState === 'checking'
                ? 'Autenticação concluída. Validando o perfil; nenhum dado será aberto até essa validação.'
                : profileState === 'error'
                  ? `Autenticação concluída, mas ${profileError.toLowerCase()}`
                  : profile
                    ? `Perfil validado como ${isCloudAdmin(profile) ? 'administrador' : 'usuário'}. O inventário ainda está bloqueado nesta versão.`
                    : 'Autenticação concluída, mas a conta não possui um perfil ativo autorizado. Solicite ao administrador que valide seu perfil.'}
            </div>
            <p>
              O login não abre a API legada. O acesso aos dados permanece sujeito às regras do
              Firestore; nenhum dado institucional deve ser usado antes da aprovação da migração.
            </p>
            <Suspense fallback={<p role="status">Carregando ferramenta de importação…</p>}>
              <CloudMigrationPanel
                user={user}
                canImport={profileState === 'active' && isCloudAdmin(profile)}
              />
            </Suspense>
            {message && (
              <div className="cloud-login-error" role="alert">
                {message}
              </div>
            )}
            <button className="cloud-login-button" disabled={busy} onClick={logout}>
              {busy ? 'Saindo…' : 'Sair'}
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
                autoComplete="email"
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
              <button
                className="cloud-login-button"
                disabled={busy || !firebaseConfigured}
                type="submit"
              >
                {busy ? 'Entrando…' : 'Entrar'}
              </button>
            </form>
            <button
              type="button"
              className="cloud-login-recover"
              disabled={busy || !firebaseConfigured}
              onClick={recoverPassword}
            >
              Esqueci minha senha
            </button>
            <small>Não tem uma conta? Solicite acesso ao administrador.</small>
          </>
        )}
        <footer>ACESSO AO INVENTÁRIO BLOQUEADO ATÉ A APROVAÇÃO DAS REGRAS</footer>
      </section>
    </main>
  );
}
