import { Injectable } from '@nestjs/common';

import type {
	OgCertificateSource,
	OgCourseSource,
	OgLessonSource,
} from '@domain/og/entities/og.entity';
import type { IOgRepository } from '@domain/og/repositories/og.repository.interface';

import { PrismaService } from '../database/prisma.service';

@Injectable()
export class PrismaOgRepository implements IOgRepository {
	public constructor(private readonly prisma: PrismaService) {}

	public async findCourse(slug: string): Promise<OgCourseSource | null> {
		const course = await this.prisma.course.findUnique({
			where: { slug },
			select: {
				id: true,
				title: true,
				description: true,
				isPublished: true,
				_count: { select: { lessons: true } },
			},
		});
		if (!course) return null;
		const rating = await this.prisma.courseReview.aggregate({
			where: { courseId: course.id, status: 'PUBLISHED' },
			_count: { _all: true },
			_avg: { rating: true },
		});
		return {
			title: course.title,
			description: course.description,
			isPublished: course.isPublished,
			lessonsCount: course._count.lessons,
			reviewsCount: rating._count._all,
			ratingAverage: rating._avg.rating,
		};
	}

	public async findLesson(lessonId: string): Promise<OgLessonSource | null> {
		const lesson = await this.prisma.lesson.findUnique({
			where: { id: lessonId },
			select: {
				title: true,
				sequenceOrder: true,
				durationSeconds: true,
				isFree: true,
				course: { select: { title: true, isPublished: true } },
				section: { select: { title: true } },
			},
		});
		return lesson
			? {
					title: lesson.title,
					sequenceOrder: lesson.sequenceOrder,
					durationSeconds: lesson.durationSeconds,
					isFree: lesson.isFree,
					courseTitle: lesson.course.title,
					isCoursePublished: lesson.course.isPublished,
					moduleTitle: lesson.section?.title ?? null,
				}
			: null;
	}

	public async findCertificate(code: string): Promise<OgCertificateSource | null> {
		return this.prisma.certificate.findUnique({
			where: { code },
			select: {
				recipientName: true,
				courseTitle: true,
				lessonsCount: true,
				issuedAt: true,
			},
		});
	}
}
