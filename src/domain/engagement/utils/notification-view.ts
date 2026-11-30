import type { NotificationRecord, NotificationView } from '../entities/engagement.entity';

/** Сколько символов ответа показать в строке уведомления */
export const NOTIFICATION_EXCERPT_LENGTH = 120;

/**
 * Начало текста в одну строку: переносы и повторные пробелы схлопываются, обрезка — по
 * границе слова с многоточием (слово, длиннее всей длины, режется как есть).
 */
export function commentExcerpt(body: string, maxLength = NOTIFICATION_EXCERPT_LENGTH): string {
	const line = body.replace(/\s+/g, ' ').trim();
	if (line.length <= maxLength) return line;
	const cut = line.slice(0, maxLength - 1);
	const lastSpace = cut.lastIndexOf(' ');
	return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

export function toNotificationView(record: NotificationRecord): NotificationView {
	const { notification } = record;
	return {
		id: notification.id,
		type: notification.type,
		isRead: notification.readAt !== null,
		createdAt: notification.createdAt,
		actor: record.actor,
		lesson: record.lesson,
		comment: { id: record.commentId, excerpt: commentExcerpt(record.commentBody) },
	};
}
