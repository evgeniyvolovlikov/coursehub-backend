import type {
	CommentAuthor,
	CommentCursor,
	CommentRecord,
	CommentStatus,
	CommentThreadRecord,
	EngagementSummary,
	EngagementTarget,
	LessonCommentEntity,
	LikedArticleView,
	LikedLessonView,
	LikedList,
	NewLessonComment,
	NotificationEntity,
	NotificationRecord,
} from '../entities/engagement.entity';
import type {
	ArticleEngagementTarget,
	CommentListQuery,
	IEngagementRepository,
	LessonEngagementTarget,
	NotificationsQuery,
	RepliesQuery,
	RootCommentsQuery,
} from '../repositories/engagement.repository.interface';

const key = (target: EngagementTarget, id: string): string => `${target}:${id}`;

/** Порядок ленты: (createdAt, id); -1 — a раньше b */
const compareFeed = (a: LessonCommentEntity, b: LessonCommentEntity): number =>
	a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);

const isAfter = (comment: LessonCommentEntity, cursor: CommentCursor): boolean =>
	compareFeed(comment, { ...comment, ...cursor }) > 0;

/** Строго раньше курсора в порядке (createdAt, id) — следующая страница «новые сверху» */
const isBefore = (item: { createdAt: Date; id: string }, cursor: CommentCursor): boolean =>
	item.createdAt.getTime() - cursor.createdAt.getTime() < 0 ||
	(item.createdAt.getTime() === cursor.createdAt.getTime() && item.id < cursor.id);

/** Вовлечённость в памяти: счётчики считаются по строкам — как триггеры в БД */
export class InMemoryEngagementRepository implements IEngagementRepository {
	public readonly lessons = new Map<string, LessonEngagementTarget>();
	public readonly articles = new Map<string, ArticleEngagementTarget>();
	/** «LESSON:id» → userId, лайкнувшие */
	public readonly likes = new Map<string, Set<string>>();
	public readonly views = new Map<string, Set<string>>();
	public readonly comments = new Map<string, LessonCommentEntity>();
	public readonly commentLikes = new Map<string, Set<string>>();
	public readonly notifications: NotificationEntity[] = [];
	public readonly authors = new Map<string, CommentAuthor>();
	/** Номер, название и курс урока для строки уведомления */
	public readonly lessonInfo = new Map<string, { number: number; title: string }>();
	/** Когда поставлен лайк: «LESSON:id|userId» → время (для «Понравилось», новые сверху) */
	public readonly likedAt = new Map<string, Date>();
	/** Часы фикстуры: каждый новый комментарий на секунду позже предыдущего */
	private clock = new Date('2026-10-20T00:00:00.000Z').getTime();
	private sequence = 0;
	/** Отдельные часы лайков: id и время комментариев в существующих тестах не сдвигаются */
	private likeClock = new Date('2026-10-20T00:00:00.000Z').getTime();

	public addLesson(id: string, isCoursePublished = true, durationSeconds = 600): this {
		this.lessons.set(id, { id, isCoursePublished, durationSeconds });
		return this;
	}

	public addArticle(id: string, isPublished = true): this {
		this.articles.set(id, { id, isPublished });
		return this;
	}

	public addLessonInfo(id: string, number: number, title: string): this {
		this.lessonInfo.set(id, { number, title });
		return this;
	}

	public addAuthor(id: string, username = id): this {
		this.authors.set(id, { id, username, avatarUrl: null });
		return this;
	}

	public async findLessonTarget(lessonId: string): Promise<LessonEngagementTarget | null> {
		return this.lessons.get(lessonId) ?? null;
	}

	public async findArticleTarget(articleId: string): Promise<ArticleEngagementTarget | null> {
		return this.articles.get(articleId) ?? null;
	}

	public async setLike(
		target: EngagementTarget,
		targetId: string,
		userId: string,
		liked: boolean,
	): Promise<void> {
		const users = this.likes.get(key(target, targetId)) ?? new Set<string>();
		const likeKey = `${key(target, targetId)}|${userId}`;
		if (liked) {
			// Повторный лайк — как ON CONFLICT DO NOTHING: время первого не меняется
			if (!users.has(userId))
				this.likedAt.set(likeKey, new Date((this.likeClock += 1000)));
			users.add(userId);
		} else {
			users.delete(userId);
			this.likedAt.delete(likeKey);
		}
		this.likes.set(key(target, targetId), users);
	}

	public async recordView(
		target: EngagementTarget,
		targetId: string,
		userId: string,
	): Promise<void> {
		const users = this.views.get(key(target, targetId)) ?? new Set<string>();
		users.add(userId);
		this.views.set(key(target, targetId), users);
	}

	public async getSummary(
		target: EngagementTarget,
		targetId: string,
		userId: string | null,
	): Promise<EngagementSummary> {
		const likes = this.likes.get(key(target, targetId)) ?? new Set<string>();
		const views = this.views.get(key(target, targetId)) ?? new Set<string>();
		return {
			viewsCount: views.size,
			likesCount: likes.size,
			commentsCount:
				target === 'LESSON'
					? [...this.comments.values()].filter(
							(c) => c.lessonId === targetId && c.status === 'PUBLISHED',
						).length
					: 0,
			likedByMe: userId !== null && likes.has(userId),
			viewedByMe: userId !== null && views.has(userId),
		};
	}

	// --- Комментарии ---

	public async findComment(
		commentId: string,
		viewerId: string | null,
	): Promise<CommentRecord | null> {
		const comment = this.comments.get(commentId);
		return comment ? this.toRecord(comment, viewerId) : null;
	}

	public async listRootComments(query: RootCommentsQuery): Promise<CommentThreadRecord[]> {
		return [...this.comments.values()]
			.filter(
				(c) =>
					c.lessonId === query.lessonId &&
					c.parentId === null &&
					(this.statusListed(c.status, query) || this.repliesOf(c.id) > 0) &&
					(query.cursor === null || !isAfter(c, query.cursor)) &&
					(query.cursor === null || c.id !== query.cursor.id),
			)
			.sort((a, b) => compareFeed(b, a))
			.slice(0, query.take)
			.map((root) => ({
				root: this.toRecord(root, query.viewerId),
				replies: this.replies(root.id, {
					...query,
					cursor: null,
					take: query.repliesTake,
				}),
			}));
	}

	public async listReplies(query: RepliesQuery): Promise<CommentRecord[]> {
		return this.replies(query.parentId, query);
	}

	public async createComment(
		data: NewLessonComment,
		notifyUserId: string | null,
	): Promise<string> {
		const { id, at } = this.nextId();
		this.comments.set(id, {
			id,
			...data,
			status: 'PUBLISHED',
			likesCount: 0,
			repliesCount: 0,
			editedAt: null,
			createdAt: at,
			updatedAt: at,
		});
		this.recount();
		if (notifyUserId !== null) {
			this.notifications.push({
				id: this.nextId().id,
				userId: notifyUserId,
				type: 'COMMENT_REPLY',
				actorId: data.authorId,
				commentId: id,
				lessonId: data.lessonId,
				readAt: null,
				createdAt: at,
			});
		}
		return id;
	}

	public async updateCommentBody(
		commentId: string,
		body: string,
		editedAt: Date,
	): Promise<void> {
		const comment = this.comments.get(commentId);
		if (comment) this.comments.set(commentId, { ...comment, body, editedAt });
	}

	public async updateCommentStatus(
		commentId: string,
		update: { status: CommentStatus; body?: string },
	): Promise<void> {
		const comment = this.comments.get(commentId);
		if (comment) this.comments.set(commentId, { ...comment, ...update });
		this.recount();
	}

	public async setCommentLike(
		commentId: string,
		userId: string,
		liked: boolean,
	): Promise<void> {
		const users = this.commentLikes.get(commentId) ?? new Set<string>();
		if (liked) users.add(userId);
		else users.delete(userId);
		this.commentLikes.set(commentId, users);
		this.recount();
	}

	// --- Уведомления ---

	public async listNotifications(query: NotificationsQuery): Promise<NotificationRecord[]> {
		return this.deliverable(query.userId)
			.filter((n) => query.cursor === null || isBefore(n, query.cursor))
			.sort(
				(a, b) =>
					b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id),
			)
			.slice(0, query.take)
			.map((n) => this.toNotificationRecord(n));
	}

	public async countUnreadNotifications(userId: string): Promise<number> {
		return this.deliverable(userId).filter((n) => n.readAt === null).length;
	}

	public async markNotificationsRead(
		userId: string,
		notificationId: string | null,
		readAt: Date,
	): Promise<void> {
		for (const [index, n] of this.notifications.entries()) {
			if (
				n.userId === userId &&
				n.readAt === null &&
				(notificationId === null || n.id === notificationId)
			) {
				this.notifications[index] = { ...n, readAt };
			}
		}
	}

	// --- «Понравилось» в профиле ---

	public async listLikedLessons(
		userId: string,
		take: number,
	): Promise<LikedList<LikedLessonView>> {
		const all = this.likedBy('LESSON', userId)
			.filter(({ id }) => this.lessons.get(id)?.isCoursePublished === true)
			.map(({ id, likedAt }) => {
				const info = this.lessonInfo.get(id);
				return {
					id,
					number: info?.number ?? 0,
					title: info?.title ?? id,
					durationSeconds: this.lessons.get(id)?.durationSeconds ?? 0,
					courseSlug: 'course',
					courseTitle: 'Курс',
					moduleNumber: null,
					likedAt,
				};
			});
		return { items: all.slice(0, take), total: all.length };
	}

	public async listLikedArticles(
		userId: string,
		take: number,
	): Promise<LikedList<LikedArticleView>> {
		const all = this.likedBy('ARTICLE', userId)
			.filter(({ id }) => this.articles.get(id)?.isPublished === true)
			.map(({ id, likedAt }) => ({
				id,
				title: id,
				code: null,
				kind: null,
				readingTimeMinutes: 0,
				likedAt,
			}));
		return { items: all.slice(0, take), total: all.length };
	}

	/** Объекты, которые лайкнул пользователь, новые лайки сверху */
	private likedBy(target: EngagementTarget, userId: string): { id: string; likedAt: Date }[] {
		const prefix = `${target}:`;
		return [...this.likes.entries()]
			.filter(([k, users]) => k.startsWith(prefix) && users.has(userId))
			.map(([k]) => {
				const id = k.slice(prefix.length);
				return { id, likedAt: this.likedAt.get(`${k}|${userId}`) ?? new Date(0) };
			})
			.sort(
				(a, b) => b.likedAt.getTime() - a.likedAt.getTime() || a.id.localeCompare(b.id),
			);
	}

	/** Как в БД: только уведомления об опубликованных ответах */
	private deliverable(userId: string): NotificationEntity[] {
		return this.notifications.filter(
			(n) =>
				n.userId === userId &&
				n.commentId !== null &&
				this.comments.get(n.commentId)?.status === 'PUBLISHED',
		);
	}

	private toNotificationRecord(n: NotificationEntity): NotificationRecord {
		const comment = this.comments.get(n.commentId ?? '');
		const info = this.lessonInfo.get(n.lessonId) ?? { number: 0, title: n.lessonId };
		return {
			notification: n,
			actor: n.actorId === null ? null : (this.authors.get(n.actorId) ?? null),
			lesson: { id: n.lessonId, ...info, courseSlug: 'modern-angular' },
			commentId: comment?.id ?? '',
			commentBody: comment?.body ?? '',
		};
	}

	/** Часы фикстуры: каждая новая запись на секунду позже предыдущей, id — валидный UUID */
	private nextId(): { id: string; at: Date } {
		this.sequence += 1;
		this.clock += 1000;
		return {
			id: `00000000-0000-4000-8000-${String(this.sequence).padStart(12, '0')}`,
			at: new Date(this.clock),
		};
	}

	private statusListed(status: CommentStatus, query: CommentListQuery): boolean {
		return status === 'PUBLISHED' || (query.includeHidden && status === 'HIDDEN');
	}

	private repliesOf(parentId: string): number {
		return [...this.comments.values()].filter(
			(c) => c.parentId === parentId && c.status === 'PUBLISHED',
		).length;
	}

	private replies(parentId: string, query: CommentListQuery): CommentRecord[] {
		return [...this.comments.values()]
			.filter(
				(c) =>
					c.parentId === parentId &&
					this.statusListed(c.status, query) &&
					(query.cursor === null || isAfter(c, query.cursor)),
			)
			.sort(compareFeed)
			.slice(0, query.take)
			.map((c) => this.toRecord(c, query.viewerId));
	}

	/** Как триггеры БД: repliesCount — опубликованные ответы, likesCount — строки лайков */
	private recount(): void {
		for (const comment of this.comments.values()) {
			this.comments.set(comment.id, {
				...comment,
				repliesCount: this.repliesOf(comment.id),
				likesCount: this.commentLikes.get(comment.id)?.size ?? 0,
			});
		}
	}

	private toRecord(comment: LessonCommentEntity, viewerId: string | null): CommentRecord {
		const replyTo = comment.replyToId ? this.comments.get(comment.replyToId) : undefined;
		const authorOf = (id: string | null): CommentAuthor | null =>
			id === null ? null : (this.authors.get(id) ?? null);
		return {
			comment,
			author: authorOf(comment.authorId),
			replyTo: replyTo ? { id: replyTo.id, author: authorOf(replyTo.authorId) } : null,
			likedByMe:
				viewerId !== null &&
				(this.commentLikes.get(comment.id)?.has(viewerId) ?? false),
		};
	}
}
