/**
 * Erros da API — corpo genérico para o cliente (código + requestId),
 * detalhe só no log do servidor (A8). Nenhuma mensagem exposta contém
 * stack trace, caminho interno, SQL ou dado sensível.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function badRequest(code: string, message: string): ApiError {
  return new ApiError(400, code, message);
}

export function notFound(code = 'NAO_ENCONTRADO'): ApiError {
  return new ApiError(404, code, 'Recurso não encontrado.');
}

export function conflict(code: string, message: string): ApiError {
  return new ApiError(409, code, message);
}

export function unprocessable(code: string, message: string): ApiError {
  return new ApiError(422, code, message);
}

export function tooLarge(code: string, message: string): ApiError {
  return new ApiError(413, code, message);
}

