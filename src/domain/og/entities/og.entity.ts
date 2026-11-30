/**
 * Карточки превью ссылок (Open Graph, этап 14): что показать в Telegram, VK, LinkedIn
 * и т. п., когда делятся курсом, уроком или сертификатом. Домен решает ЧТО написать;
 * как нарисовать (SVG → PNG) — инфраструктура. Собственные минимальные типы.
 */

export type OgCardKind = 'COURSE' | 'LESSON' | 'CERTIFICATE';

export interface OgCard {
	kind: OgCardKind;
	/** Строка над заголовком: «Курс», «Урок 28 · Signals» */
	eyebrow: string;
	title: string;
	subtitle: string | null;
	/** Короткие факты внизу: «172 урока», «★ 4,8 · 37 отзывов» */
	meta: string[];
}

export interface OgCourseSource {
	title: string;
	description: string;
	isPublished: boolean;
	lessonsCount: number;
	reviewsCount: number;
	/** null — отзывов нет */
	ratingAverage: number | null;
}

export interface OgLessonSource {
	title: string;
	sequenceOrder: number;
	durationSeconds: number;
	isFree: boolean;
	courseTitle: string;
	isCoursePublished: boolean;
	/** null — модуль ещё не вычислен */
	moduleTitle: string | null;
}

export interface OgCertificateSource {
	recipientName: string;
	courseTitle: string;
	lessonsCount: number;
	issuedAt: Date;
}
