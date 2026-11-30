import type {
	CertificateActor,
	CertificateCourseTarget,
	CertificateView,
	MyCertificateState,
} from '../entities/certificate.entity';
import {
	CertificateCodeExhaustedException,
	CertificateCourseNotFoundException,
	CertificateNotAllowedException,
	CertificateNotFoundException,
} from '../exceptions/certificate.exceptions';
import type { ICertificateRepository } from '../repositories/certificate.repository.interface';
import {
	CERTIFICATE_CODE_ATTEMPTS,
	type RandomBytes,
	certificateBlockReason,
	generateCertificateCode,
	normalizeCertificateCode,
	recipientDisplayName,
	secureRandomBytes,
	toCertificateView,
} from '../utils/certificate-policy';

/** Неопубликованный курс для не-админа — тот же 404, что и несуществующий */
async function loadVisibleCourse(
	repository: ICertificateRepository,
	slug: string,
	actor: CertificateActor,
): Promise<CertificateCourseTarget> {
	const course = await repository.findCourseBySlug(slug);
	if (!course || !(course.isPublished || actor.role === 'ADMIN')) {
		throw new CertificateCourseNotFoundException(slug);
	}
	return course;
}

/**
 * Прогресс и сертификат по курсу. Выданный сертификат остаётся действительным, даже
 * если в курс потом добавили уроки: eligible = true, reason = null.
 */
export class GetMyCertificateStateUseCase {
	public constructor(private readonly repository: ICertificateRepository) {}

	public async execute(slug: string, actor: CertificateActor): Promise<MyCertificateState> {
		const course = await loadVisibleCourse(this.repository, slug, actor);
		const [completedLessons, issued] = await Promise.all([
			this.repository.countCompletedLessons(course.id, actor.id),
			this.repository.findByUser(course.id, actor.id),
		]);
		const reason = issued
			? null
			: certificateBlockReason(actor, completedLessons, course.lessonsCount);
		return {
			eligible: reason === null,
			reason,
			completedLessons,
			totalLessons: course.lessonsCount,
			certificate: issued ? toCertificateView(issued) : null,
		};
	}
}

/**
 * Выпуск сертификата. Идемпотентен: повторный вызов (и гонка двух вкладок) возвращает
 * уже выданный документ с тем же кодом, а не создаёт второй.
 */
export class IssueCertificateUseCase {
	public constructor(
		private readonly repository: ICertificateRepository,
		private readonly now: () => Date = () => new Date(),
		private readonly random: RandomBytes = secureRandomBytes,
	) {}

	public async execute(slug: string, actor: CertificateActor): Promise<CertificateView> {
		const course = await loadVisibleCourse(this.repository, slug, actor);
		const issued = await this.repository.findByUser(course.id, actor.id);
		if (issued) return toCertificateView(issued);

		const completed = await this.repository.countCompletedLessons(course.id, actor.id);
		const reason = certificateBlockReason(actor, completed, course.lessonsCount);
		if (reason !== null) {
			throw new CertificateNotAllowedException(reason, completed, course.lessonsCount);
		}

		const recipient = await this.repository.findRecipient(actor.id);
		const recipientName = recipient ? recipientDisplayName(recipient) : '';
		const issuedAt = this.now();

		for (let attempt = 0; attempt < CERTIFICATE_CODE_ATTEMPTS; attempt++) {
			const result = await this.repository.insertCertificate({
				code: generateCertificateCode(this.random),
				courseId: course.id,
				userId: actor.id,
				// Профиль создаётся при регистрации; без него — пустое имя запретит CHECK,
				// поэтому подставляем нейтральное
				recipientName: recipientName.length > 0 ? recipientName : 'Студент',
				courseTitle: course.title,
				lessonsCount: course.lessonsCount,
				issuedAt,
			});
			if (result.status !== 'code_taken') return toCertificateView(result.record);
		}
		throw new CertificateCodeExhaustedException();
	}
}

/** Публичная проверка подлинности по коду — без входа */
export class GetCertificateByCodeUseCase {
	public constructor(private readonly repository: ICertificateRepository) {}

	public async execute(rawCode: string): Promise<CertificateView> {
		const code = normalizeCertificateCode(rawCode);
		const record = code ? await this.repository.findByCode(code) : null;
		if (!record) throw new CertificateNotFoundException(rawCode.slice(0, 32));
		return toCertificateView(record);
	}
}

/** «Мои сертификаты» в личном кабинете */
export class ListMyCertificatesUseCase {
	public constructor(private readonly repository: ICertificateRepository) {}

	public async execute(actor: CertificateActor): Promise<CertificateView[]> {
		const records = await this.repository.listByUser(actor.id);
		return records.map(toCertificateView);
	}
}
