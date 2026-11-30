import type {
	CertificateCourseTarget,
	CertificateRecipient,
	CertificateRecord,
	NewCertificate,
} from '../entities/certificate.entity';

/** Итог попытки выпуска: код занят — сгенерировать другой; уже выдан — вернуть выданный */
export type CertificateInsertResult =
	| { status: 'created'; record: CertificateRecord }
	| { status: 'exists'; record: CertificateRecord }
	| { status: 'code_taken' };

export interface ICertificateRepository {
	findCourseBySlug(slug: string): Promise<CertificateCourseTarget | null>;
	/** Сколько уроков ЭТОГО курса пользователь отметил просмотренными */
	countCompletedLessons(courseId: string, userId: string): Promise<number>;
	findRecipient(userId: string): Promise<CertificateRecipient | null>;
	findByUser(courseId: string, userId: string): Promise<CertificateRecord | null>;
	findByCode(code: string): Promise<CertificateRecord | null>;
	/** Сертификаты пользователя, новые сверху */
	listByUser(userId: string): Promise<CertificateRecord[]>;
	/**
	 * Вставка с опорой на уникальные индексы БД: (courseId, userId) и code.
	 * Гонка двух запросов выпуска — 'exists' с уже выданным сертификатом.
	 */
	insertCertificate(data: NewCertificate): Promise<CertificateInsertResult>;
}
