import { Injectable } from '@nestjs/common';

import { Prisma } from '@prisma/client';

import type {
	CertificateCourseTarget,
	CertificateEntity,
	CertificateRecipient,
	CertificateRecord,
	NewCertificate,
} from '@domain/certificate/entities/certificate.entity';
import type {
	CertificateInsertResult,
	ICertificateRepository,
} from '@domain/certificate/repositories/certificate.repository.interface';

import { PrismaService } from '../../database/prisma.service';

const CERTIFICATE_SELECT = {
	id: true,
	code: true,
	courseId: true,
	userId: true,
	recipientName: true,
	courseTitle: true,
	lessonsCount: true,
	issuedAt: true,
	course: { select: { slug: true } },
} as const satisfies Prisma.CertificateSelect;

interface CertificateRow extends CertificateEntity {
	course: { slug: string };
}

const toRecord = ({ course, ...certificate }: CertificateRow): CertificateRecord => ({
	certificate,
	courseSlug: course.slug,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isUniqueViolation = (error: any): boolean =>
	error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

@Injectable()
export class PrismaCertificateRepository implements ICertificateRepository {
	public constructor(private readonly prisma: PrismaService) {}

	public async findCourseBySlug(slug: string): Promise<CertificateCourseTarget | null> {
		const course = await this.prisma.course.findUnique({
			where: { slug },
			select: {
				id: true,
				slug: true,
				title: true,
				isPublished: true,
				_count: { select: { lessons: true } },
			},
		});
		return course
			? {
					id: course.id,
					slug: course.slug,
					title: course.title,
					isPublished: course.isPublished,
					lessonsCount: course._count.lessons,
				}
			: null;
	}

	public async countCompletedLessons(courseId: string, userId: string): Promise<number> {
		return this.prisma.userLessonProgress.count({
			where: { userId, isCompleted: true, lesson: { courseId } },
		});
	}

	public async findRecipient(userId: string): Promise<CertificateRecipient | null> {
		return this.prisma.profile.findUnique({
			where: { userId },
			select: { username: true, firstName: true, lastName: true },
		});
	}

	public async findByUser(
		courseId: string,
		userId: string,
	): Promise<CertificateRecord | null> {
		const row = await this.prisma.certificate.findUnique({
			where: { courseId_userId: { courseId, userId } },
			select: CERTIFICATE_SELECT,
		});
		return row ? toRecord(row) : null;
	}

	public async findByCode(code: string): Promise<CertificateRecord | null> {
		const row = await this.prisma.certificate.findUnique({
			where: { code },
			select: CERTIFICATE_SELECT,
		});
		return row ? toRecord(row) : null;
	}

	public async listByUser(userId: string): Promise<CertificateRecord[]> {
		const rows = await this.prisma.certificate.findMany({
			where: { userId },
			orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
			select: CERTIFICATE_SELECT,
		});
		return rows.map(toRecord);
	}

	public async insertCertificate(data: NewCertificate): Promise<CertificateInsertResult> {
		try {
			const row = await this.prisma.certificate.create({
				data,
				select: CERTIFICATE_SELECT,
			});
			return { status: 'created', record: toRecord(row) };
		} catch (error) {
			if (!isUniqueViolation(error)) throw error;
			// Уникальных индекса два. Если сертификат по (курс, пользователь) уже есть —
			// это гонка двух запросов выпуска; иначе совпал код — домен сгенерирует новый.
			// Так не зависим от формата meta.target, который у driver adapters отличается.
			const existing = await this.findByUser(data.courseId, data.userId);
			return existing ? { status: 'exists', record: existing } : { status: 'code_taken' };
		}
	}
}
