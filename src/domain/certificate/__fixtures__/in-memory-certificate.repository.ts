import type {
	CertificateCourseTarget,
	CertificateEntity,
	CertificateRecipient,
	CertificateRecord,
	NewCertificate,
} from '../entities/certificate.entity';
import type {
	CertificateInsertResult,
	ICertificateRepository,
} from '../repositories/certificate.repository.interface';

/** Сертификаты в памяти — с той же уникальностью (курс, пользователь) и code, что в БД */
export class InMemoryCertificateRepository implements ICertificateRepository {
	public readonly courses = new Map<string, CertificateCourseTarget>();
	public readonly certificates: CertificateEntity[] = [];
	public readonly recipients = new Map<string, CertificateRecipient>();
	/** «courseId:userId» → пройдено уроков */
	public readonly progress = new Map<string, number>();
	/** Коды, которые «уже заняты» чужими сертификатами — для проверки повторов генерации */
	public readonly takenCodes = new Set<string>();
	public insertCalls = 0;
	private sequence = 0;

	public addCourse(slug: string, lessonsCount = 172, isPublished = true): this {
		this.courses.set(slug, {
			id: `course-${slug}`,
			slug,
			title: `Курс ${slug}`,
			isPublished,
			lessonsCount,
		});
		return this;
	}

	public addRecipient(
		userId: string,
		username: string,
		firstName: string | null = null,
		lastName: string | null = null,
	): this {
		this.recipients.set(userId, { username, firstName, lastName });
		return this;
	}

	public setProgress(slug: string, userId: string, completed: number): this {
		this.progress.set(`course-${slug}:${userId}`, completed);
		return this;
	}

	public async findCourseBySlug(slug: string): Promise<CertificateCourseTarget | null> {
		const course = this.courses.get(slug);
		return course ? { ...course } : null;
	}

	public async countCompletedLessons(courseId: string, userId: string): Promise<number> {
		return this.progress.get(`${courseId}:${userId}`) ?? 0;
	}

	public async findRecipient(userId: string): Promise<CertificateRecipient | null> {
		return this.recipients.get(userId) ?? null;
	}

	public async findByUser(
		courseId: string,
		userId: string,
	): Promise<CertificateRecord | null> {
		const found = this.certificates.find(
			(item) => item.courseId === courseId && item.userId === userId,
		);
		return found ? this.toRecord(found) : null;
	}

	public async findByCode(code: string): Promise<CertificateRecord | null> {
		const found = this.certificates.find((item) => item.code === code);
		return found ? this.toRecord(found) : null;
	}

	public async listByUser(userId: string): Promise<CertificateRecord[]> {
		return this.certificates
			.filter((item) => item.userId === userId)
			.sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime())
			.map((item) => this.toRecord(item));
	}

	public async insertCertificate(data: NewCertificate): Promise<CertificateInsertResult> {
		this.insertCalls++;
		const existing = await this.findByUser(data.courseId, data.userId);
		if (existing) return { status: 'exists', record: existing };
		if (
			this.takenCodes.has(data.code) ||
			this.certificates.some((c) => c.code === data.code)
		) {
			return { status: 'code_taken' };
		}
		const certificate: CertificateEntity = { id: `cert-${++this.sequence}`, ...data };
		this.certificates.push(certificate);
		return { status: 'created', record: this.toRecord(certificate) };
	}

	private toRecord(certificate: CertificateEntity): CertificateRecord {
		const course = [...this.courses.values()].find(
			(item) => item.id === certificate.courseId,
		);
		return { certificate: { ...certificate }, courseSlug: course?.slug ?? '' };
	}
}
