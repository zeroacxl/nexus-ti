import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import App from '../App.jsx';
import {
  firebaseConfigured,
  getFirebaseAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from '../lib/firebaseClient.js';
import { isCloudAdmin, readCloudProfileState, subscribeCloudProfile } from '../lib/cloudAccess.js';
import { resolveAuthLoginEmail } from '../lib/usernameAuth.js';
import {
  createCloudProfileSession,
  describeProfileState,
  unauthenticatedProfileState,
} from '../lib/cloudProfileState.js';
import {
  loginErrorMessage,
  recoveryErrorMessage,
  recoverySuccessMessage,
} from '../lib/authFeedback.js';
import '../styles/app.css';
import './cloudLoginPreview.css';

const CloudMigrationPanel = lazy(() => import('./CloudMigrationPanel.jsx'));
const CloudUserCreationPanel = lazy(() => import('./CloudUserCreationPanel.jsx'));

export default function CloudLoginPreview() {
  const [user, setUser] = useState(undefined);
  const [profileState, setProfileState] = useState({
    status: 'loading',
    uid: '',
    email: '',
    path: 'perfis/(aguardando autenticação)',
    projectId: '',
    profile: null,
    code: '',
    message: '',
  });
  const profileSessionRef = useRef(null);
  const isAdmin = isCloudAdmin(profileState.profile);
  const adminProfileError = describeProfileState(profileState);
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!firebaseConfigured || !auth) {
      setUser(null);
      setProfileState(unauthenticatedProfileState());
      return undefined;
    }

    let current = true;
    const profileSession = createCloudProfileSession({
      getCurrentUser: () => auth.currentUser,
      readProfile: readCloudProfileState,
      subscribeProfile: subscribeCloudProfile,
      onState: setProfileState,
      projectId: auth.app.options.projectId || '',
    });
    profileSessionRef.current = profileSession;

    const unsubscribe = onAuthStateChanged(auth, authenticatedUser => {
      if (!current) return;
      setUser(authenticatedUser);
      profileSession.setUser(authenticatedUser);
    });

    return () => {
      current = false;
      profileSession.dispose();
      profileSessionRef.current = null;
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
      const authEmail = resolveAuthLoginEmail(loginIdentifier);
      await signInWithEmailAndPassword(auth, authEmail, password);
      setPassword('');
    } catch (error) {
      setMessage(
        ['username/invalid', 'auth/login-required'].includes(error?.code)
          ? error.message
          : loginErrorMessage(error),
      );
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
    if (!loginIdentifier.trim()) {
      setMessage('Informe seu e-mail para solicitar a recuperação de senha.');
      return;
    }
    if (!loginIdentifier.includes('@')) {
      setMessage('Para redefinir a senha de uma conta interna, solicite ajuda ao administrador.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, loginIdentifier.trim());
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
      setUser(null);
      profileSessionRef.current?.setUser(null);
    } catch {
      setMessage('Não foi possível encerrar a sessão agora. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  if (user) {
    return (
      <App
        cloudUser={user}
        cloudProfileStatus={profileState.status}
        cloudProfileDiagnostic={adminProfileError}
        onCloudLogout={logout}
        canImportBackup={isAdmin}
        canManageUsers={isAdmin}
        backupImportPanel={
          isAdmin ? (
            <Suspense fallback={<p role="status">Carregando ferramenta de importação…</p>}>
              <CloudMigrationPanel user={user} canImport={isAdmin} />
            </Suspense>
          ) : null
        }
        userCreationPanel={
          isAdmin ? (
            <Suspense fallback={<p role="status">Carregando formulário de usuário…</p>}>
              <CloudUserCreationPanel />
            </Suspense>
          ) : null
        }
      />
    );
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
        <h1>Entrar no Nexus TI</h1>
        {user === undefined ? (
          <p role="status">Verificando acesso…</p>
        ) : (
          <>
            <p>Entre com seu usuário ou e-mail e a senha cadastrados pelo administrador.</p>
            <form onSubmit={login}>
              <label htmlFor="cloud-login-identifier">Usuário ou e-mail</label>
              <input
                id="cloud-login-identifier"
                type="text"
                value={loginIdentifier}
                onChange={event => setLoginIdentifier(event.target.value)}
                placeholder="ex.: douglas.monteiro ou felipsa2@gmail.com"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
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
