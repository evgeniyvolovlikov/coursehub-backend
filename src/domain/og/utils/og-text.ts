import type {
	OgCard,
	OgCertificateSource,
	OgCourseSource,
	OgLessonSource,
} from '../entities/og.entity';

/** Описание курса на карточке — первые слова, без хвоста на полуслове */
const SUBTITLE_MAX_LENGTH = 140;
const SECONDS_PER_MINUTE = 60;

/** «1 урок», «3 урока», «172 урока» */
export function pluralRu(count: number, forms: readonly [string, string, string]): string {
	const mod10 = count % 10;
	const mod100 = count % 100;
	const form =
		mod10 === 1 && mod100 !== 11
			? forms[0]
			: mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
				? forms[1]
				: forms[2];
	return `${count} ${form}`;
}

const lessons = (count: number): string => pluralRu(count, ['урок', 'урока', 'уроков']);

/** «4,8» */
export function formatRating(value: number): string {
	return value.toFixed(1).replace('.', ',');
}

/** «12 мин»; меньше минуты — «1 мин» */
export function formatDuration(seconds: number): string {
	return `${Math.max(1, Math.round(seconds / SECONDS_PER_MINUTE))} мин`;
}

/** «23 октября 2026» — дата выдачи по UTC */
export function formatDateRu(date: Date): string {
	return new Intl.DateTimeFormat('ru', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	})
		.format(date)
		.replace(/\s?г\.$/, '');
}

/** Обрезка по границе слова с многоточием; пробелы и переносы схлопываются */
export function clampText(text: string, max: number): string {
	const clean = text.replace(/\s+/g, ' ').trim();
	if (clean.length <= max) return clean;
	const cut = clean.slice(0, max - 1);
	const lastSpace = cut.lastIndexOf(' ');
	return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:—-]+$/, '')}…`;
}

export function courseCard(course: OgCourseSource): OgCard {
	const meta = [lessons(course.lessonsCount)];
	if (course.ratingAverage !== null && course.reviewsCount > 0) {
		meta.push(
			`★ ${formatRating(course.ratingAverage)} · ${pluralRu(course.reviewsCount, ['отзыв', 'отзыва', 'отзывов'])}`,
		);
	}
	const description = course.description.trim();
	return {
		kind: 'COURSE',
		eyebrow: 'Онлайн-курс',
		title: course.title,
		subtitle: description ? clampText(description, SUBTITLE_MAX_LENGTH) : null,
		meta,
	};
}

export function lessonCard(lesson: OgLessonSource): OgCard {
	const meta: string[] = [];
	if (lesson.durationSeconds > 0) meta.push(formatDuration(lesson.durationSeconds));
	if (lesson.isFree) meta.push('Бесплатный урок');
	return {
		kind: 'LESSON',
		eyebrow: lesson.moduleTitle
			? `Урок ${lesson.sequenceOrder} · ${lesson.moduleTitle}`
			: `Урок ${lesson.sequenceOrder}`,
		title: lesson.title,
		subtitle: lesson.courseTitle,
		meta,
	};
}

export function certificateCard(certificate: OgCertificateSource): OgCard {
	return {
		kind: 'CERTIFICATE',
		eyebrow: 'Сертификат о прохождении курса',
		title: certificate.recipientName,
		subtitle: certificate.courseTitle,
		meta: [lessons(certificate.lessonsCount), formatDateRu(certificate.issuedAt)],
	};
}
