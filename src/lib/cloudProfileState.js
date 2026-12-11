const allowedRoles = new Set(['admin', 'usuario']);

function identity(user, projectId = '') {
  const uid = user?.uid || '';
  return {
    uid,
    email: user?.email || '',
    path: uid ? `perfis/${uid}` : 'perfis/(usuário não autenticado)',
    projectId: projectId || 'não informado',
  };
}

export function loadingProfileState(user, projectId) {
  return { ...identity(user, projectId), status: 'loading', profile: null, code: '', message: '' };
}

export function unauthenticatedProfileState(projectId) {
  return {
    ...identity(null, projectId),
    status: 'unauthenticated',
    profile: null,
    code: 'auth/unauthenticated',
    message: 'Aguardando uma sessão Firebase autenticada.',
  };
}

export function profileStateFromDocument(user, exists, data, projectId) {
  const base = identity(user, projectId);
  if (!exists) {
    return {
      ...base,
      status: 'missing',
      profile: null,
      code: 'firestore/not-found',
      message: 'O documento do perfil não existe.',
    };
  }
  if (data?.ativo !== true) {
    return {
      ...base,
      status: 'inactive',
      profile: null,
      code: 'profile/inactive',
      message: 'O documento existe, mas ativo não é o booleano true.',
    };
  }
  if (!allowedRoles.has(data?.perfil)) {
    return {
      ...base,
      status: 'invalid-role',
      profile: null,
      code: 'profile/invalid-role',
      message: `O perfil ativo tem um papel não autorizado: ${String(data?.perfil)}.`,
    };
  }

  const profile = {
    uid: base.uid,
    email: base.email,
    nome: typeof data.nome === 'string' ? data.nome.slice(0, 100) : '',
    perfil: data.perfil,
    ativo: true,
  };
  return {
    ...base,
    status: data.perfil === 'admin' ? 'active-admin' : 'active-user',
    profile,
    code: '',
    message: '',
  };
}

export function profileErrorState(user, error, projectId) {
  const originalCode = String(error?.code || error?.name || 'firestore/unknown');
  const normalizedCode = originalCode.toLowerCase();
  const status = normalizedCode.includes('permission-denied')
    ? 'permission-denied'
    : normalizedCode.includes('network') ||
        normalizedCode.includes('unavailable') ||
        normalizedCode.includes('deadline-exceeded')
      ? 'network-error'
      : 'firestore-error';
  return {
    ...identity(user, projectId),
    status,
    profile: null,
    code: originalCode,
    message: String(error?.message || 'Erro do Firestore sem mensagem.'),
  };
}

export function describeProfileState(state) {
  if (!state || state.status === 'active-admin') return '';

  const context = `UID: ${state.uid || '(nenhum)'}; e-mail: ${state.email || '(não disponível)'}; caminho: ${state.path || 'perfis/(uid desconhecido)'}; projeto Firebase: ${state.projectId || 'não informado'}.`;
  const messages = {
    loading: 'Carregando perfil do Firestore.',
    unauthenticated: 'Usuário ainda não autenticado no Firebase.',
    missing: 'Documento de perfil inexistente.',
    inactive: 'Documento existe, mas a conta está inativa; ativo precisa ser booleano true.',
    'invalid-role': 'Documento ativo, mas perfil não é admin nem usuario.',
    'active-user': 'Perfil ativo sem permissão administrativa (perfil usuario).',
    'permission-denied': 'O Firestore negou permissão para ler o perfil.',
    'network-error': 'Falha de rede ao consultar o Firestore.',
    'firestore-error': 'Falha ao consultar o perfil no Firestore.',
  };
  const reason = messages[state.status] || 'Estado de perfil desconhecido.';
  const error = state.code ? ` Código: ${state.code}.` : '';
  const detail = state.message ? ` Detalhe: ${state.message}` : '';
  return `${reason} ${context}${error}${detail}`;
}

export function createCloudProfileSession({
  getCurrentUser,
  readProfile,
  subscribeProfile,
  onState,
  projectId = '',
}) {
  let generation = 0;
  let disposed = false;
  let unsubscribe = () => {};

  const currentFor = (expectedGeneration, user) => {
    if (disposed || generation !== expectedGeneration) return false;
    return getCurrentUser()?.uid === user.uid;
  };

  const setUser = user => {
    generation += 1;
    const expectedGeneration = generation;
    unsubscribe();
    unsubscribe = () => {};

    if (!user?.uid) {
      onState(unauthenticatedProfileState(projectId));
      return;
    }

    onState(loadingProfileState(user, projectId));
    Promise.resolve()
      .then(() => readProfile(user))
      .then(state => {
        if (!currentFor(expectedGeneration, user)) return;
        onState(state);
        unsubscribe = subscribeProfile(user, nextState => {
          if (currentFor(expectedGeneration, user)) onState(nextState);
        });
      })
      .catch(error => {
        if (currentFor(expectedGeneration, user))
          onState(profileErrorState(user, error, projectId));
      });
  };

  const dispose = () => {
    disposed = true;
    generation += 1;
    unsubscribe();
    unsubscribe = () => {};
  };

  return { setUser, dispose };
}
