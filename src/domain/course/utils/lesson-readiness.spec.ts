import { isLessonReady } from './lesson-readiness';

describe('isLessonReady', () => {
	it.each([
		[null, false],
		[undefined, false],
		['', false],
		['   ', false],
		['https://kinescope.io/abc', true],
	])('videoUrl=%p → %p', (videoUrl, expected) => {
		expect(isLessonReady(videoUrl)).toBe(expected);
	});

	it('считает текстовый урок готовым без видео', () => {
		expect(
			isLessonReady(null, {
				type: 'TEXT',
				data: { format: 'MARKDOWN', content: 'Текст' },
			}),
		).toBe(true);
		expect(
			isLessonReady(null, { type: 'TEXT', data: { format: 'MARKDOWN', content: '   ' } }),
		).toBe(false);
	});
});
