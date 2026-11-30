import {
	type ArgumentsHost,
	Catch,
	type ExceptionFilter,
	HttpException,
	HttpStatus,
} from '@nestjs/common';

import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/node';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';

import {
	type DomainErrorKind,
	DomainException,
	ValidationDomainError,
} from '@domain/shared/domain-exception';

interface ErrorBody {
	status: number;
	message: string | string[];
	error: string;
}

const INTERNAL_MESSAGE = 'Внутренняя ошибка сервера';

// Единственное место, где доменная категория превращается в HTTP-статус
const KIND_TO_STATUS: Record<DomainErrorKind, HttpStatus> = {
	NOT_FOUND: HttpStatus.NOT_FOUND,
	CONFLICT: HttpStatus.CONFLICT,
	FORBIDDEN: HttpStatus.FORBIDDEN,
	UNAUTHENTICATED: HttpStatus.UNAUTHORIZED,
	VALIDATION: HttpStatus.BAD_REQUEST,
	INTERNAL: HttpStatus.INTERNAL_SERVER_ERROR,
};

// Ошибки уровня БД, которые означают ошибку клиента, а не сервера
const PRISMA_ERRORS: Record<string, ErrorBody> = {
	P2002: {
		status: HttpStatus.CONFLICT,
		message: 'Запись с такими уникальными значениями уже существует.',
		error: 'ConflictError',
	},
	P2003: {
		status: HttpStatus.CONFLICT,
		message: 'Операция невозможна из-за связанных данных.',
		error: 'ConflictError',
	},
	P2025: {
		status: HttpStatus.NOT_FOUND,
		message: 'Запись не найдена.',
		error: 'NotFoundError',
	},
};

@Catch()
export class DomainExceptionFilter implements ExceptionFilter {
	public constructor(private readonly logger: PinoLogger) {
		this.logger.setContext(DomainExceptionFilter.name);
	}

	public catch(exception: unknown, host: ArgumentsHost): void {
		if (host.getType() !== 'http') {
			Sentry.captureException(exception);
			this.logger.error({ err: exception }, 'Unhandled non-HTTP exception');
			return;
		}

		const ctx = host.switchToHttp();
		const response = ctx.getResponse<Response>();
		const request = ctx.getRequest<Request & { id?: unknown }>();
		const { status, message, error } = this.toErrorBody(exception);

		// Любая 5xx (включая InternalDomainError и неизвестные ошибки) — в лог и Sentry.
		// Клиенту наружу уходит только общий текст: без стектрейсов и SQL.
		if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
			Sentry.captureException(exception);
			this.logger.error(
				{ err: exception, url: request.url, method: request.method },
				exception instanceof Error ? exception.message : 'Unknown error',
			);
		}

		// Ответ уже частично отправлен (стрим/redirect) — повторная запись бросит ERR_HTTP_HEADERS_SENT
		if (response.headersSent) return;

		response.status(status).json({
			statusCode: status,
			error,
			message,
			path: request.url,
			requestId: typeof request.id === 'string' ? request.id : undefined,
			timestamp: new Date().toISOString(),
		});
	}

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	private toErrorBody(exception: any): ErrorBody {
		if (exception instanceof DomainException) {
			const status = KIND_TO_STATUS[exception.kind];
			return {
				status,
				message:
					status >= HttpStatus.INTERNAL_SERVER_ERROR
						? INTERNAL_MESSAGE
						: this.domainMessage(exception),
				error: exception.name,
			};
		}

		if (exception instanceof HttpException) {
			const resp = exception.getResponse();
			const message =
				typeof resp === 'string'
					? resp
					: (((resp as Record<string, unknown>)['message'] as
							string | string[] | undefined) ?? exception.message);
			return { status: exception.getStatus(), message, error: exception.name };
		}

		if (exception instanceof Prisma.PrismaClientKnownRequestError) {
			const mapped = PRISMA_ERRORS[exception.code];
			if (mapped) return mapped;
		}

		return {
			status: HttpStatus.INTERNAL_SERVER_ERROR,
			message: INTERNAL_MESSAGE,
			error: 'InternalServerError',
		};
	}

	// Список нарушений — массивом, как у ValidationPipe; иначе — текст ошибки
	private domainMessage(exception: DomainException): string | string[] {
		if (exception instanceof ValidationDomainError && exception.details.length > 0) {
			return [...exception.details];
		}
		return exception.message;
	}
}
