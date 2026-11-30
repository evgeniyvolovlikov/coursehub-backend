import type { LessonTextBlock } from '../entities/course.entity';

/** Готовность вычисляется по наличию видео или непустого текстового материала. */
export const isLessonReady = (
	videoUrl: string | null | undefined,
	block?: LessonTextBlock | null,
): boolean =>
	(typeof videoUrl === 'string' && videoUrl.trim().length > 0) ||
	(block?.type === 'TEXT' && block.data.content.trim().length > 0);
