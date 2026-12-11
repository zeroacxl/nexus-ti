const INTERNAL_AUTH_DOMAIN = 'nexusti.local';
const VALID_USERNAME = /^[a-z0-9._-]{1,40}$/;

export function normalizeUsername(value) {
  const username = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '');

  if (!VALID_USERNAME.test(username)) {
    throw Object.assign(
      new Error(
        'Use letras, números, ponto, hífen ou sublinhado; espaços e acentos são removidos.',
      ),
      { code: 'username/invalid' },
    );
  }
  return username;
}

export function normalizeDisplayName(value) {
  const name = String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!name) {
    throw Object.assign(new Error('Informe o nome da pessoa.'), { code: 'user/name-required' });
  }
  if (name.length > 100) {
    throw Object.assign(new Error('O nome deve ter no máximo 100 caracteres.'), {
      code: 'user/name-too-long',
    });
  }
  return name;
}

export function usernameToInternalEmail(value) {
  return `${normalizeUsername(value)}@${INTERNAL_AUTH_DOMAIN}`;
}

export function resolveAuthLoginEmail(value) {
  const login = String(value || '').trim();
  if (!login) {
    throw Object.assign(new Error('Informe seu usuário ou e-mail.'), {
      code: 'auth/login-required',
    });
  }
  return login.includes('@') ? login : usernameToInternalEmail(login);
}

export function prepareAdminUser(name, username) {
  const normalizedName = normalizeDisplayName(name);
  const normalizedUsername = normalizeUsername(username);
  const emailInterno = `${normalizedUsername}@${INTERNAL_AUTH_DOMAIN}`;
  return {
    nome: normalizedName,
    usuario: normalizedUsername,
    emailInterno,
    perfil: 'admin',
    ativo: true,
  };
}

export function userCreationErrorMessage(error) {
  switch (error?.code) {
    case 'auth/email-already-in-use':
      return 'Este nome de usuário já está cadastrado. Escolha outro.';
    case 'auth/weak-password':
      return 'A senha precisa ter ao menos seis caracteres.';
    case 'auth/invalid-email':
      return 'Não foi possível gerar o login interno. Confira o nome de usuário.';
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
    case 'username/invalid':
      return 'Usuário inválido. Use letras, números, ponto, hífen ou sublinhado; espaços e acentos são removidos.';
    case 'user/name-required':
      return 'Informe o nome da pessoa.';
    case 'user/name-too-long':
      return 'O nome deve ter no máximo 100 caracteres.';
    default:
      return error?.message || 'Não foi possível criar o usuário. Tente novamente.';
  }
}
