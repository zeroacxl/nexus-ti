export class ApiResponseError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiResponseError';
    this.status = status;
  }
}

const isJsonContentType = value =>
  /(?:^|\s|;)application\/(?:[\w.+-]+\+)?json(?:\s*;|$)/i.test(String(value || ''));

/** Reads only successful JSON responses. HTML fallbacks and unavailable APIs become safe errors. */
export async function requestApiJson(input, init) {
  let response;
  try {
    response = await fetch(input, init);
  } catch {
    throw new ApiResponseError('API indisponível. Verifique se o servidor está ativo.');
  }

  if (!response.ok) {
    throw new ApiResponseError(`API indisponível (HTTP ${response.status}).`, response.status);
  }
  if (!isJsonContentType(response.headers.get('content-type'))) {
    throw new ApiResponseError(
      'A API está indisponível ou retornou uma resposta não JSON.',
      response.status,
    );
  }

  try {
    return await response.json();
  } catch {
    throw new ApiResponseError('A API retornou um JSON inválido.', response.status);
  }
}
