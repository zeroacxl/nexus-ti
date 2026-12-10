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
import { isCloudAdmin, subscribeCloudProfile } from '../lib/cloudAccess.js';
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
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminProfileError, setAdminProfileError] = useState('');
  const profileCheckId = useRef(0);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!firebaseConfigured || !auth) {
      setUser(null);
      setIsAdmin(false);
      return undefined;
    }

    let current = true;
    let stopProfileSubscription = () => {};
    const unsubscribe = onAuthStateChanged(auth, authenticatedUser => {
      if (!current) return;
      stopProfileSubscription();
      const checkId = ++profileCheckId.current;
      setUser(authenticatedUser);
      setIsAdmin(false);
      setAdminProfileError('');
      if (!authenticatedUser) return;

      // Firestore Listen keeps role changes current; if blocked, subscribeCloudProfile retries with getDocs.
      stopProfileSubscription = subscribeCloudProfile(
        authenticatedUser,
        profile => {
          if (!current || profileCheckId.current !== checkId) return;
          setIsAdmin(isCloudAdmin(profile));
          setAdminProfileError(
            profile
              ? ''
              : 'Esta conta não possui um perfil ativo autorizado em perfis/{uid}. Confira se o documento existe e contém perfil admin/usuario e ativo true.',
          );
        },
        error => {
          if (!current || profileCheckId.current !== checkId) return;
          setIsAdmin(false);
          setAdminProfileError(
            error?.code === 'permission-denied'
              ? 'Não foi possível ler seu perfil no Firestore. As regras precisam permitir a leitura de perfis/{uid}; os controles administrativos permanecerão ocultos até a validação.'
              : 'Não foi possível verificar seu perfil de administrador no Firestore. Verifique a conexão e tente novamente.',
          );
        },
      );
    });

    return () => {
      current = false;
      stopProfileSubscription();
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
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword('');
      setUser(credential.user);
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
      setUser(null);
      setIsAdmin(false);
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
        adminProfileError={adminProfileError}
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
