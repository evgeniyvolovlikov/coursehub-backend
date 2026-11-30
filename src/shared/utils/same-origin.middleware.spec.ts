import type { NextFunction, Request, Response } from 'express';

import { sameOriginMiddleware } from './same-origin.middleware';

interface Outcome {
	passed: boolean;
	status: number | null;
}

function run(method: string, origin?: string): Outcome {
	const outcome: Outcome = { passed: false, status: null };
	const req = { method, headers: origin === undefined ? {} : { origin } } as Request;
	const res = {
		status(code: number) {
			outcome.status = code;
			return this;
		},
		json: () => res,
	} as unknown as Response;
	const next: NextFunction = () => {
		outcome.passed = true;
	};
	sameOriginMiddleware('https://ngalg.dev/')(req, res, next);
	return outcome;
}

describe('sameOriginMiddleware', () => {
	it('пропускает изменяющий запрос со своего сайта', () => {
		expect(run('POST', 'https://ngalg.dev')).toEqual({ passed: true, status: null });
	});

	it('отклоняет изменяющий запрос с чужого сайта и поддомена', () => {
		expect(run('POST', 'https://evil.example')).toEqual({ passed: false, status: 403 });
		expect(run('DELETE', 'https://staging.ngalg.dev')).toEqual({
			passed: false,
			status: 403,
		});
		expect(run('PATCH', 'null')).toEqual({ passed: false, status: 403 });
	});

	it('не трогает чтение и запросы без Origin (SSR, smoke, e2e)', () => {
		expect(run('GET', 'https://evil.example').passed).toBe(true);
		expect(run('OPTIONS', 'https://evil.example').passed).toBe(true);
		expect(run('POST').passed).toBe(true);
	});
});
