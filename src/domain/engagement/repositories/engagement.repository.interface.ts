import type {
	CommentCursor,
	CommentRecord,
	CommentStatus,
	CommentThreadRecord,
	EngagementSummary,
	EngagementTarget,
	LikedArticleView,
	LikedLessonView,
	LikedList,
	NewLessonComment,
	NotificationRecord,
} from '../entities/engagement.entity';

/** Урок как объект вовлечённости: виден, если курс опубликован (или смотрит админ) */
export interface LessonEngagementTarget {
	id: string;
	isCoursePublished: boolean;
	durationSeconds: number;
}

export interface ArticleEngagementTarget {
	id: string;
	isPublished: boolean;
}

/**
 * Какие комментарии попадают в выборку — зеркало isCommentListed (comment-policy.ts):
 *  - опубликованные — всегда; скрытые — только при includeHidden (смотрит админ);
 *  - корень с опубликованными ответами — всегда, даже удалённый: заглушка держит ветку.
 * viewerId — для likedByMe; null у гостя.
 */
export interface CommentListQuery {
	cursor: CommentCursor | null;
	/** Сколько вернуть: use-case просит на один больше страницы, чтобы понять «есть ещё» */
	take: number;
	includeHidden: boolean;
	viewerId: string | null;
}

export interface RootCommentsQuery extends CommentListQuery {
	lessonId: string;
	/** Сколько первых ответов приложить к каждому корню */
	repliesTake: number;
}

export interface RepliesQuery extends CommentListQuery {
	parentId: string;
}

/**
 * Уведомления пользователя, новые сверху. В выборку и в счётчик попадают только
 * уведомления об опубликованных ответах: удалённый или скрытый ответ — не повод звать.
 */
export interface NotificationsQuery {
	userId: string;
	cursor: CommentCursor | null;
	take: number;
}

// Токен — в @domain/shared/repository-tokens
export interface IEngagementRepository {
	findLessonTarget(lessonId: string): Promise<LessonEngagementTarget | null>;
	findArticleTarget(articleId: string): Promise<ArticleEngagementTarget | null>;

	/** Идемпотентно: повторный лайк и снятие несуществующего ничего не меняют */
	setLike(
		target: EngagementTarget,
		targetId: string,
		userId: string,
		liked: boolean,
	): Promise<void>;

	/**
	 * Идемпотентно: первый просмотр вставляет строку (триггер +1 к viewsCount), повтор
	 * ничего не меняет. Кого считать, решает use-case — репозиторий пишет без проверок.
	 */
	recordView(target: EngagementTarget, targetId: string, userId: string): Promise<void>;

	/** Счётчики (их ведут триггеры БД) и состояние пользователя; userId null — гость */
	getSummary(
		target: EngagementTarget,
		targetId: string,
		userId: string | null,
	): Promise<EngagementSummary>;

	// --- Комментарии (счётчики likesCount, repliesCount, lessons.commentsCount — триггеры) ---

	findComment(commentId: string, viewerId: string | null): Promise<CommentRecord | null>;

	/** Корни урока: новые сверху; ответы каждого — по времени */
	listRootComments(query: RootCommentsQuery): Promise<CommentThreadRecord[]>;

	/** Ответы ветки по времени, после курсора */
	listReplies(query: RepliesQuery): Promise<CommentRecord[]>;

	/**
	 * Комментарий и, если notifyUserId задан, уведомление «вам ответили» — одной
	 * транзакцией: уведомление не появится без ответа и наоборот. Возвращает id.
	 */
	createComment(data: NewLessonComment, notifyUserId: string | null): Promise<string>;

	updateCommentBody(commentId: string, body: string, editedAt: Date): Promise<void>;

	/** Удаление/скрытие/восстановление; body задаётся, только если его нужно стереть */
	updateCommentStatus(
		commentId: string,
		update: { status: CommentStatus; body?: string },
	): Promise<void>;

	/** Идемпотентно, как лайк урока */
	setCommentLike(commentId: string, userId: string, liked: boolean): Promise<void>;

	// --- Уведомления ---

	listNotifications(query: NotificationsQuery): Promise<NotificationRecord[]>;

	countUnreadNotifications(userId: string): Promise<number>;

	/**
	 * Пометить прочитанными: конкретное уведомление или все (notificationId null).
	 * Только свои и только ещё не прочитанные — повтор ничего не меняет.
	 */
	markNotificationsRead(
		userId: string,
		notificationId: string | null,
		readAt: Date,
	): Promise<void>;

	// --- «Понравилось» в профиле ---

	/**
	 * Лайкнутые пользователем уроки, новые лайки сверху, не больше take.
	 * Только уроки опубликованных курсов — и в списке, и в total.
	 */
	listLikedLessons(userId: string, take: number): Promise<LikedList<LikedLessonView>>;

	/** Лайкнутые статьи, новые лайки сверху; только опубликованные */
	listLikedArticles(userId: string, take: number): Promise<LikedList<LikedArticleView>>;
}
