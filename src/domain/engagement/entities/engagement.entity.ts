/**
 * Вовлечённость: просмотры, лайки, комментарии под видеоуроками, уведомления об ответах.
 * Собственные минимальные типы, без импорта сущностей user/course/article: прямой импорт
 * соседних доменов запрещён границами архитектуры.
 *
 * Счётчики хранятся денормализованно (lessons.viewsCount и т. п.) и ведутся триггерами БД,
 * поэтому домен их читает, но никогда не пересчитывает и не пишет.
 */
import type { ArticleKind } from '@domain/shared/curriculum';

export type EngagementRole = 'USER' | 'ADMIN';

/** Кто совершает действие. null в use-case'ах — гость: читать можно, писать и лайкать нельзя */
export interface EngagementActor {
	id: string;
	role: EngagementRole;
}

export type EngagementTarget = 'LESSON' | 'ARTICLE';

/** Счётчики под видео и статьёй; у статьи commentsCount всегда 0 (комментарии только у уроков) */
export interface EngagementCounters {
	viewsCount: number;
	likesCount: number;
	commentsCount: number;
}

/** Счётчики + состояние текущего пользователя; у гостя liked/viewed — false */
export interface EngagementSummary extends EngagementCounters {
	likedByMe: boolean;
	viewedByMe: boolean;
}

export type CommentStatus = 'PUBLISHED' | 'DELETED' | 'HIDDEN';

export const COMMENT_STATUSES: readonly CommentStatus[] = ['PUBLISHED', 'DELETED', 'HIDDEN'];

export interface CommentAuthor {
	id: string;
	username: string;
	avatarUrl: string | null;
}

/** Строка lesson_comments */
export interface LessonCommentEntity {
	id: string;
	lessonId: string;
	/** null — аккаунт автора удалён */
	authorId: string | null;
	/** Корень ветки; null — комментарий верхнего уровня */
	parentId: string | null;
	/** На какой комментарий ветки ответили; null — на корень или комментарий удалён */
	replyToId: string | null;
	body: string;
	status: CommentStatus;
	likesCount: number;
	repliesCount: number;
	editedAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
}

/** Где окажется новый ответ: всегда в ветке корня, один уровень вложенности */
export interface ReplyPlacement {
	parentId: string;
	replyToId: string;
	/** Кому отправить уведомление «вам ответили»; null — автор ответа отвечает сам себе или удалён */
	notifyUserId: string | null;
}

/** Новый комментарий или ответ; модуль, курс и прочее — не нужны: ветка уже в уроке */
export interface NewLessonComment {
	lessonId: string;
	authorId: string;
	parentId: string | null;
	replyToId: string | null;
	body: string;
}

/** Позиция в ленте: (createdAt, id) — id разводит комментарии одной миллисекунды */
export interface CommentCursor {
	createdAt: Date;
	id: string;
}

/** Строка комментария + то, что нужно для показа конкретному пользователю */
export interface CommentRecord {
	comment: LessonCommentEntity;
	/** null — аккаунт удалён */
	author: CommentAuthor | null;
	/** Кому ответили; null — ответ на корень ветки или исходный комментарий удалён из БД */
	replyTo: { id: string; author: CommentAuthor | null } | null;
	likedByMe: boolean;
}

/** Корень ленты и первые ответы ветки (на один больше показа — признак «есть ещё») */
export interface CommentThreadRecord {
	root: CommentRecord;
	replies: CommentRecord[];
}

/** Что текущий пользователь может сделать с комментарием — кнопки на клиенте */
export interface CommentPermissions {
	canReply: boolean;
	canEdit: boolean;
	canDelete: boolean;
	canRestore: boolean;
}

/** Комментарий в ответе API. body null — удалён или скрыт (заглушка в ветке) */
export interface CommentView {
	id: string;
	lessonId: string;
	parentId: string | null;
	replyTo: { id: string; username: string | null } | null;
	author: CommentAuthor | null;
	body: string | null;
	status: CommentStatus;
	likesCount: number;
	likedByMe: boolean;
	repliesCount: number;
	editedAt: Date | null;
	createdAt: Date;
	permissions: CommentPermissions;
}

export interface CommentThreadView extends CommentView {
	/** Первые ответы ветки по времени */
	replies: CommentView[];
	/** Курсор для «Ещё ответы»; null — ветка показана целиком */
	repliesCursor: string | null;
}

export interface CommentPage<T> {
	items: T[];
	/** null — больше нет */
	nextCursor: string | null;
}

export interface CommentLikeSummary {
	likesCount: number;
	likedByMe: boolean;
}

export type NotificationType = 'COMMENT_REPLY';

export interface NotificationEntity {
	id: string;
	userId: string;
	type: NotificationType;
	actorId: string | null;
	commentId: string | null;
	lessonId: string;
	readAt: Date | null;
	createdAt: Date;
}

/** Уведомление + то, что нужно для строки в колокольчике */
export interface NotificationRecord {
	notification: NotificationEntity;
	actor: CommentAuthor | null;
	lesson: { id: string; number: number; title: string; courseSlug: string };
	/** Текст ответа, о котором уведомление: в выборку попадают только опубликованные */
	commentId: string;
	commentBody: string;
}

/** Строка в списке уведомлений */
export interface NotificationView {
	id: string;
	type: NotificationType;
	isRead: boolean;
	createdAt: Date;
	/** Кто ответил; null — аккаунт удалён */
	actor: CommentAuthor | null;
	/** Куда вести по клику: курс, урок и комментарий в нём */
	lesson: { id: string; number: number; title: string; courseSlug: string };
	comment: { id: string; excerpt: string };
}

export interface UnreadNotificationsCount {
	unreadCount: number;
}

// --- «Понравилось» в профиле ---

/** Лайкнутый видеоурок: только из опубликованных курсов */
export interface LikedLessonView {
	id: string;
	/** Сквозной номер урока в курсе */
	number: number;
	title: string;
	durationSeconds: number;
	courseSlug: string;
	courseTitle: string;
	/** «02» — модуль урока по диапазонам силлабуса; null — урок вне модулей */
	moduleNumber: string | null;
	likedAt: Date;
}

/** Лайкнутая статья: только опубликованные */
export interface LikedArticleView {
	id: string;
	title: string;
	/** «Гл-08»; null — статья без кода (вне боковой панели) */
	code: string | null;
	kind: ArticleKind | null;
	readingTimeMinutes: number;
	likedAt: Date;
}

/** Последние лайки и их общее число: список ограничен, счётчик — нет */
export interface LikedList<T> {
	items: T[];
	total: number;
}

export interface MyLikesView {
	lessons: LikedList<LikedLessonView>;
	articles: LikedList<LikedArticleView>;
}
