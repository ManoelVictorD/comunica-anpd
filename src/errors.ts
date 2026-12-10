/**
 * Erros da API — corpo genérico para o cliente (código + requestId),
 * detalhe só no log do servidor (A8). Nenhuma mensagem exposta contém
 * stack trace, caminho interno, SQL ou dado sensível.
 */
import type { FastifyReply, FastifyRequest } from 'fastify';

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

/** Handler central: mapeia qualquer erro para o corpo genérico. */
export function errorHandler(
  error: Error,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  const requestId = request.id;
  if (error instanceof ApiError) {
    request.log.warn({ code: error.code, requestId }, 'erro da API');
    void reply.status(error.status).send({
      erro: { codigo: error.code, mensagem: error.message, requestId },
    });
    return;
  }
  if (error.name === 'ValidationError' || 'validation' in error) {
    void reply.status(400).send({
      erro: {
        codigo: 'ENTRADA_INVALIDA',
        mensagem: 'Entrada inválida. Verifique os campos e tente novamente.',
        requestId,
      },
    });
    return;
  }
  // Erro inesperado: detalhe só no log do servidor, nunca na resposta.
  request.log.error({ err: error, requestId }, 'erro interno');
  void reply.status(500).send({
    erro: {
      codigo: 'ERRO_INTERNO',
      mensagem: 'Erro interno. Tente novamente.',
      requestId,
    },
  });
}
