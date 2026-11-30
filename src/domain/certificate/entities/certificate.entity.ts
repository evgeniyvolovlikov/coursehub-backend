/**
 * Сертификат о прохождении курса (этап 13). Выдаётся один раз на пользователя и курс,
 * когда отмечены просмотренными ВСЕ уроки курса. Имя получателя, название курса и
 * число уроков фиксируются снимком в момент выдачи: позже курс может вырасти, а
 * пользователь — сменить имя, но выданный документ от этого не меняется.
 * Собственные минимальные типы: соседние домены (user, course) напрямую не импортируются.
 */

export type CertificateRole = 'USER' | 'ADMIN';

export interface CertificateActor {
	id: string;
	role: CertificateRole;
}

/** Курс как основание для сертификата: виден, если опубликован (или смотрит админ) */
export interface CertificateCourseTarget {
	id: string;
	slug: string;
	title: string;
	isPublished: boolean;
	/** Сколько уроков в курсе сейчас */
	lessonsCount: number;
}

/** Данные профиля, из которых собирается имя на сертификате */
export interface CertificateRecipient {
	username: string;
	firstName: string | null;
	lastName: string | null;
}

/** Строка certificates */
export interface CertificateEntity {
	id: string;
	/** Публичный код проверки: XXXX-XXXX-XXXX */
	code: string;
	courseId: string;
	userId: string;
	recipientName: string;
	courseTitle: string;
	lessonsCount: number;
	issuedAt: Date;
}

/** Сертификат вместе с текущим slug курса — для ссылки «перейти к курсу» */
export interface CertificateRecord {
	certificate: CertificateEntity;
	courseSlug: string;
}

export type NewCertificate = Omit<CertificateEntity, 'id'>;

/** Публичное представление: без userId и внутренних id */
export interface CertificateView {
	code: string;
	recipientName: string;
	courseTitle: string;
	courseSlug: string;
	lessonsCount: number;
	issuedAt: Date;
}

export type CertificateBlockReason = 'ADMIN' | 'NOT_COMPLETED';

/** Состояние «моего» сертификата по курсу: прогресс и выданный документ, если есть */
export interface MyCertificateState {
	/** Можно выпустить сертификат прямо сейчас (или он уже выпущен) */
	eligible: boolean;
	/** Почему нельзя: null — можно или уже выдан */
	reason: CertificateBlockReason | null;
	completedLessons: number;
	totalLessons: number;
	certificate: CertificateView | null;
}
