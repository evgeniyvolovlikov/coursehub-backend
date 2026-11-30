import { sanitizeHtml } from '@shared/utils/html-sanitizer.util';

import { LessonTextBlock } from '../entities/course.entity';

export function sanitizeLessonBlock(block?: LessonTextBlock | null): LessonTextBlock | null {
	if (!block) return null;

	if (
		block.type === 'TEXT' &&
		block.data?.format === 'HTML' &&
		typeof block.data.content === 'string'
	) {
		return {
			...block,
			data: {
				...block.data,
				content: sanitizeHtml(block.data.content),
			},
		};
	}

	return block;
}
