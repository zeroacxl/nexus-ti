const INVALID_CREDENTIALS =
  'Não foi possível entrar. Confira seu usuário ou e-mail e a senha cadastrados.';
const GENERIC_RECOVERY =
  'Se houver uma conta para esse e-mail, você receberá as instruções de recuperação.';

export function loginErrorMessage(error) {
  switch (error?.code) {
    case 'auth/invalid-email':
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return INVALID_CREDENTIALS;
    case 'auth/too-many-requests':
      return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
    case 'auth/network-request-failed':
      return 'Sem conexão com o serviço de autenticação. Verifique a rede e tente novamente.';
    case 'auth/unauthorized-domain':
      return 'Este endereço ainda não está autorizado no Firebase Authentication.';
    case 'auth/operation-not-allowed':
      return 'O acesso com usuário/e-mail e senha não está habilitado no Firebase Authentication.';
    case 'auth/invalid-api-key':
    case 'auth/app-not-authorized':
      return 'A configuração web deste aplicativo não foi autorizada no projeto Firebase.';
    default:
      return INVALID_CREDENTIALS;
  }
}

export function recoveryErrorMessage(error) {
  switch (error?.code) {
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      // Mantém resposta indistinguível para não revelar se o e-mail tem conta.
      return GENERIC_RECOVERY;
    case 'auth/too-many-requests':
      return 'Muitas solicitações. Aguarde alguns minutos e tente novamente.';
    case 'auth/network-request-failed':
      return 'Sem conexão com o serviço de autenticação. Verifique a rede e tente novamente.';
    case 'auth/unauthorized-domain':
      return 'Este endereço ainda não está autorizado no Firebase Authentication.';
    default:
      return 'Não foi possível solicitar a recuperação agora. Tente novamente mais tarde.';
  }
}

export function recoverySuccessMessage() {
  return GENERIC_RECOVERY;
}
