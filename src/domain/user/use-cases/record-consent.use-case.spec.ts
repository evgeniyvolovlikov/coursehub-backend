import type { DomainLogger } from '@domain/shared/logger.port';

import type {
	ConsentRecordData,
	IUserRepository,
} from '../repositories/user.repository.interface';
import { isConsentVersion } from '../utils/consent-policy';
import { RecordConsentUseCase } from './record-consent.use-case';

class FakeConsentRepository {
	public readonly rows: ConsentRecordData[] = [];

	public async recordConsent(data: ConsentRecordData): Promise<boolean> {
		const exists = this.rows.some(
			(row) =>
				row.userId === data.userId &&
				row.kind === data.kind &&
				row.version === data.version,
		);
		if (exists) return false;
		this.rows.push(data);
		return true;
	}
}

describe('isConsentVersion', () => {
	it('редакция — реальная дата ГГГГ-ММ-ДД', () => {
		expect(isConsentVersion('2026-10-29')).toBe(true);
		expect(isConsentVersion('2028-02-29')).toBe(true);
	});

	it('невозможные даты и чужие форматы не проходят', () => {
		for (const value of [
			'2026-02-30',
			'2027-02-29',
			'2026-13-01',
			'29.10.2026',
			'2026-10-29x',
			'',
			null,
			20261029,
		]) {
			expect(isConsentVersion(value)).toBe(false);
		}
	});
});

describe('RecordConsentUseCase', () => {
	let repository: FakeConsentRepository;
	let warnings: string[];
	let useCase: RecordConsentUseCase;
	const meta = { ip: '203.0.113.7', userAgent: 'Mozilla/5.0' };

	beforeEach(() => {
		repository = new FakeConsentRepository();
		warnings = [];
		const logger: DomainLogger = {
			log: () => undefined,
			warn: (message) => {
				warnings.push(message);
			},
		};
		useCase = new RecordConsentUseCase(repository as unknown as IUserRepository, logger);
	});

	it('записывает редакцию, время берёт база, IP и браузер — из запроса', async () => {
		const created = await useCase.execute({
			userId: 'user-1',
			kind: 'PERSONAL_DATA',
			version: '2026-10-29',
			meta,
		});

		expect(created).toBe(true);
		expect(repository.rows).toEqual([
			{
				userId: 'user-1',
				kind: 'PERSONAL_DATA',
				version: '2026-10-29',
				ip: '203.0.113.7',
				userAgent: 'Mozilla/5.0',
			},
		]);
	});

	it('повторный вход с той же редакцией — без дубля', async () => {
		const input = {
			userId: 'user-1',
			kind: 'PERSONAL_DATA' as const,
			version: '2026-10-29',
			meta,
		};
		await useCase.execute(input);

		expect(await useCase.execute(input)).toBe(false);
		expect(repository.rows).toHaveLength(1);
	});

	it('новая редакция документа — новая строка', async () => {
		await useCase.execute({
			userId: 'user-1',
			kind: 'PERSONAL_DATA',
			version: '2026-10-29',
			meta,
		});
		await useCase.execute({
			userId: 'user-1',
			kind: 'PERSONAL_DATA',
			version: '2027-01-15',
			meta,
		});

		expect(repository.rows.map((row) => row.version)).toEqual(['2026-10-29', '2027-01-15']);
	});

	it('нет редакции (cookie истекла, вход в обход сайта) — вход не ломается, пишется предупреждение', async () => {
		expect(
			await useCase.execute({
				userId: 'user-1',
				kind: 'PERSONAL_DATA',
				version: undefined,
				meta,
			}),
		).toBe(false);
		expect(repository.rows).toEqual([]);
		expect(warnings).toEqual(['Login without consent version']);
	});

	it('мусор вместо редакции не записывается', async () => {
		await useCase.execute({
			userId: 'user-1',
			kind: 'PERSONAL_DATA',
			version: "'; DROP",
			meta,
		});
		expect(repository.rows).toEqual([]);
	});
});
