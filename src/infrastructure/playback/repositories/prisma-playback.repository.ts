import { Injectable } from '@nestjs/common';

import type {
	PlaybackCourseTarget,
	PlaybackLessonRef,
	PlaybackLessonTarget,
	PlaybackPosition,
	PlaybackPositionWithLesson,
} from '@domain/playback/entities/playback.entity';
import type {
	IPlaybackRepository,
	SavePlaybackPosition,
} from '@domain/playback/repositories/playback.repository.interface';

import { PrismaService } from '../../database/prisma.service';

const LESSON_REF_SELECT = { id: true, title: true, sequenceOrder: true } as const;

@Injectable()
export class PrismaPlaybackRepository implements IPlaybackRepository {
	public constructor(private readonly prisma: PrismaService) {}

	public async findLesson(lessonId: string): Promise<PlaybackLessonTarget | null> {
		const lesson = await this.prisma.lesson.findUnique({
			where: { id: lessonId },
			select: {
				id: true,
				courseId: true,
				isFree: true,
				durationSeconds: true,
				course: { select: { isPublished: true } },
			},
		});
		return lesson
			? {
					id: lesson.id,
					courseId: lesson.courseId,
					isFree: lesson.isFree,
					isCoursePublished: lesson.course.isPublished,
					durationSeconds: lesson.durationSeconds,
				}
			: null;
	}

	public async findCourseBySlug(slug: string): Promise<PlaybackCourseTarget | null> {
		return this.prisma.course.findUnique({
			where: { slug },
			select: { id: true, isPublished: true },
		});
	}

	public async hasCourseAccess(courseId: string, userId: string): Promise<boolean> {
		const access = await this.prisma.courseAccess.findUnique({
			where: { userId_courseId: { userId, courseId } },
			select: { userId: true },
		});
		return access !== null;
	}

	public async findPosition(
		userId: string,
		lessonId: string,
	): Promise<PlaybackPosition | null> {
		return this.prisma.lessonPlaybackPosition.findUnique({
			where: { userId_lessonId: { userId, lessonId } },
			select: {
				lessonId: true,
				positionSeconds: true,
				durationSeconds: true,
				updatedAt: true,
			},
		});
	}

	public async savePosition(data: SavePlaybackPosition): Promise<void> {
		const { userId, lessonId, positionSeconds, durationSeconds, updatedAt } = data;
		await this.prisma.lessonPlaybackPosition.upsert({
			where: { userId_lessonId: { userId, lessonId } },
			create: { userId, lessonId, positionSeconds, durationSeconds, updatedAt },
			update: { positionSeconds, durationSeconds, updatedAt },
		});
	}

	public async findLatestInCourse(
		courseId: string,
		userId: string,
	): Promise<PlaybackPositionWithLesson | null> {
		return this.prisma.lessonPlaybackPosition.findFirst({
			where: { userId, lesson: { courseId } },
			orderBy: { updatedAt: 'desc' },
			select: {
				lessonId: true,
				positionSeconds: true,
				durationSeconds: true,
				updatedAt: true,
				lesson: { select: LESSON_REF_SELECT },
			},
		});
	}

	public async findNextLesson(
		courseId: string,
		afterSequenceOrder: number,
	): Promise<PlaybackLessonRef | null> {
		return this.prisma.lesson.findFirst({
			where: { courseId, sequenceOrder: { gt: afterSequenceOrder } },
			orderBy: { sequenceOrder: 'asc' },
			select: LESSON_REF_SELECT,
		});
	}
}
