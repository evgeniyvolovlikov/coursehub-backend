import {
	PLAYBACK_RULE,
	clampPosition,
	effectivePlaybackDuration,
	isWatchedToEnd,
	resumeSecondsFor,
} from './playback-policy';

describe('playback-policy', () => {
	it('длительность: из БД, иначе из плеера, иначе неизвестна', () => {
		expect(effectivePlaybackDuration(600, 590)).toBe(600);
		expect(effectivePlaybackDuration(0, 590.6)).toBe(591);
		expect(effectivePlaybackDuration(0, null)).toBeNull();
		expect(effectivePlaybackDuration(0, Number.NaN)).toBeNull();
	});

	it('позиция: целые секунды от 0 до конца ролика', () => {
		expect(clampPosition(12.9, 600)).toBe(12);
		expect(clampPosition(-5, 600)).toBe(0);
		expect(clampPosition(700, 600)).toBe(600);
		expect(clampPosition(Number.NaN, 600)).toBe(0);
		expect(clampPosition(1e9, null)).toBe(PLAYBACK_RULE.MAX_SECONDS);
	});

	it('досмотрен — последние 15 секунд', () => {
		expect(isWatchedToEnd(586, 600)).toBe(true);
		expect(isWatchedToEnd(585, 600)).toBe(false);
		expect(isWatchedToEnd(10_000, null)).toBe(false);
	});

	it('откуда продолжить', () => {
		expect(resumeSecondsFor(4, 600)).toBeNull();
		expect(resumeSecondsFor(5, 600)).toBe(5);
		expect(resumeSecondsFor(300, 600)).toBe(300);
		expect(resumeSecondsFor(590, 600)).toBeNull();
		expect(resumeSecondsFor(3600, null)).toBe(3600);
	});
});
