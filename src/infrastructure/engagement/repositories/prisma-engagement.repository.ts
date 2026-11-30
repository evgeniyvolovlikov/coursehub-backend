import { Injectable } from '@nestjs/common';

import type { Prisma } from '@prisma/client';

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
	NotificationRecord,
} from '@domain/engagement/entities/engagement.entity';
import type {
	ArticleEngagementTarget,
	CommentListQuery,
	IEngagementRepository,
	LessonEngagementTarget,
	NotificationsQuery,
	RepliesQuery,
	RootCommentsQuery,
} from '@domain/engagement/repositories/engagement.repository.interface';
import { formatArticleCode, formatModuleNumber } from '@domain/shared/curriculum';

import { PrismaService } from '../../database/prisma.service';

const EMPTY_COUNTERS = { viewsCount: 0, likesCount: 0, commentsCount: 0 } as const;

/** Гостю likedByMe не нужен: фильтр по несуществующему id всегда даёт пустой список */
const NO_VIEWER = '00000000-0000-0000-0000-000000000000';
/** Профиль создаётся при регистрации; если его нет — нейтральное имя вместо падения */
const FALLBACK_USERNAME = 'Пользователь';

const AUTHOR_SELECT = {
	select: { id: true, profile: { select: { username: true, avatarUrl: true } } },
} as const;

const COMMENT_SELECT_BASE = {
	id: true,
	lessonId: true,
	authorId: true,
	parentId: true,
	replyToId: true,
	body: true,
	status: true,
	likesCount: true,
	repliesCount: true,
	editedAt: true,
	createdAt: true,
	updatedAt: true,
	author: AUTHOR_SELECT,
	replyTo: { select: { id: true, author: AUTHOR_SELECT } },
} as const satisfies Prisma.LessonCommentSelect;

/** Выборка комментария + «лайкнул ли я»: у гостя фильтр по NO_VIEWER даёт пустой список */
type CommentSelect = typeof COMMENT_SELECT_BASE & {
	likes: { where: { userId: string }; select: { userId: true } };
};

const commentSelect = (viewerId: string | null): CommentSelect => ({
	...COMMENT_SELECT_BASE,
	likes: { where: { userId: viewerId ?? NO_VIEWER }, select: { userId: true } },
});

interface AuthorRow {
	id: string;
	profile: { username: string; avatarUrl: string | null } | null;
}

interface CommentRow extends LessonCommentEntity {
	author: AuthorRow | null;
	replyTo: { id: string; author: AuthorRow | null } | null;
	likes: { userId: string }[];
}

const toAuthor = (row: AuthorRow | null): CommentAuthor | null =>
	row
		? {
				id: row.id,
				username: row.profile?.username ?? FALLBACK_USERNAME,
				avatarUrl: row.profile?.avatarUrl ?? null,
			}
		: null;

const toRecord = ({ author, replyTo, likes, ...comment }: CommentRow): CommentRecord => ({
	comment,
	author: toAuthor(author),
	replyTo: replyTo ? { id: replyTo.id, author: toAuthor(replyTo.author) } : null,
	likedByMe: likes.length > 0,
});

/** Статусы в выборке — зеркало isCommentListed: скрытые видит только админ */
const listedStatuses = (query: CommentListQuery): CommentStatus[] =>
	query.includeHidden ? ['PUBLISHED', 'HIDDEN'] : ['PUBLISHED'];

/**
 * Условие «строго после курсора» в порядке (createdAt, id): asc — позже, desc — раньше.
 * Структурный тип подходит и к LessonCommentWhereInput, и к NotificationWhereInput.
 */
interface CursorWhere {
	OR?: (
		| { createdAt: { gt: Date } | { lt: Date } }
		| { createdAt: Date; id: { gt: string } | { lt: string } }
	)[];
}

const afterCursor = (cursor: CommentCursor | null, direction: 'asc' | 'desc'): CursorWhere => {
	if (cursor === null) return {};
	const { createdAt, id } = cursor;
	return direction === 'asc'
		? { OR: [{ createdAt: { gt: createdAt } }, { createdAt, id: { gt: id } }] }
		: { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] };
};

/** Уведомление показывается, только пока ответ опубликован (зеркало NotificationsQuery) */
const deliverableNotifications = (userId: string): Prisma.NotificationWhereInput => ({
	userId,
	comment: { is: { status: 'PUBLISHED' } },
});

@Injectable()
export class PrismaEngagementRepository implements IEngagementRepository {
	public constructor(private readonly prisma: PrismaService) {}

	public async findLessonTarget(lessonId: string): Promise<LessonEngagementTarget | null> {
		const lesson = await this.prisma.lesson.findUnique({
			where: { id: lessonId },
			select: {
				id: true,
				durationSeconds: true,
				course: { select: { isPublished: true } },
			},
		});
		return lesson
			? {
					id: lesson.id,
					durationSeconds: lesson.durationSeconds,
					isCoursePublished: lesson.course.isPublished,
				}
			: null;
	}

	public async findArticleTarget(articleId: string): Promise<ArticleEngagementTarget | null> {
		const article = await this.prisma.article.findUnique({
			where: { id: articleId },
			select: { id: true, status: true },
		});
		return article ? { id: article.id, isPublished: article.status === 'PUBLISHED' } : null;
	}

	public async setLike(
		target: EngagementTarget,
		targetId: string,
		userId: string,
		liked: boolean,
	): Promise<void> {
		// createMany + skipDuplicates = INSERT … ON CONFLICT DO NOTHING: повтор не трогает
		// счётчик (триггер AFTER INSERT срабатывает только на реально вставленную строку)
		if (target === 'LESSON') {
			if (liked) {
				await this.prisma.lessonLike.createMany({
					data: [{ userId, lessonId: targetId }],
					skipDuplicates: true,
				});
			} else {
				await this.prisma.lessonLike.deleteMany({
					where: { userId, lessonId: targetId },
				});
			}
			return;
		}

		if (liked) {
			await this.prisma.articleLike.createMany({
				data: [{ userId, articleId: targetId }],
				skipDuplicates: true,
			});
		} else {
			await this.prisma.articleLike.deleteMany({
				where: { userId, articleId: targetId },
			});
		}
	}

	public async recordView(
		target: EngagementTarget,
		targetId: string,
		userId: string,
	): Promise<void> {
		// ON CONFLICT DO NOTHING: повторный просмотр не вставляет строку — триггер не срабатывает
		if (target === 'LESSON') {
			await this.prisma.lessonView.createMany({
				data: [{ userId, lessonId: targetId }],
				skipDuplicates: true,
			});
			return;
		}
		await this.prisma.articleView.createMany({
			data: [{ userId, articleId: targetId }],
			skipDuplicates: true,
		});
	}

	public async getSummary(
		target: EngagementTarget,
		targetId: string,
		userId: string | null,
	): Promise<EngagementSummary> {
		return target === 'LESSON'
			? this.getLessonSummary(targetId, userId)
			: this.getArticleSummary(targetId, userId);
	}

	private async getLessonSummary(
		lessonId: string,
		userId: string | null,
	): Promise<EngagementSummary> {
		const [counters, like, view] = await Promise.all([
			this.prisma.lesson.findUnique({
				where: { id: lessonId },
				select: { viewsCount: true, likesCount: true, commentsCount: true },
			}),
			userId
				? this.prisma.lessonLike.findUnique({
						where: { userId_lessonId: { userId, lessonId } },
						select: { userId: true },
					})
				: null,
			userId
				? this.prisma.lessonView.findUnique({
						where: { userId_lessonId: { userId, lessonId } },
						select: { userId: true },
					})
				: null,
		]);
		return { ...(counters ?? EMPTY_COUNTERS), likedByMe: !!like, viewedByMe: !!view };
	}

	private async getArticleSummary(
		articleId: string,
		userId: string | null,
	): Promise<EngagementSummary> {
		const [counters, like, view] = await Promise.all([
			this.prisma.article.findUnique({
				where: { id: articleId },
				select: { viewsCount: true, likesCount: true },
			}),
			userId
				? this.prisma.articleLike.findUnique({
						where: { userId_articleId: { userId, articleId } },
						select: { userId: true },
					})
				: null,
			userId
				? this.prisma.articleView.findUnique({
						where: { userId_articleId: { userId, articleId } },
						select: { userId: true },
					})
				: null,
		]);
		return {
			viewsCount: counters?.viewsCount ?? 0,
			likesCount: counters?.likesCount ?? 0,
			// Комментарии есть только у видеоуроков
			commentsCount: 0,
			likedByMe: !!like,
			viewedByMe: !!view,
		};
	}

	// --- Комментарии ---

	public async findComment(
		commentId: string,
		viewerId: string | null,
	): Promise<CommentRecord | null> {
		const row = await this.prisma.lessonComment.findUnique({
			where: { id: commentId },
			select: commentSelect(viewerId),
		});
		return row ? toRecord(row as CommentRow) : null;
	}

	public async listRootComments(query: RootCommentsQuery): Promise<CommentThreadRecord[]> {
		const statuses = listedStatuses(query);
		const rows = await this.prisma.lessonComment.findMany({
			where: {
				lessonId: query.lessonId,
				parentId: null,
				AND: [
					// Удалённый корень с ответами остаётся заглушкой
					{ OR: [{ status: { in: statuses } }, { repliesCount: { gt: 0 } }] },
					afterCursor(query.cursor, 'desc'),
				],
			},
			orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
			take: query.take,
			select: {
				...commentSelect(query.viewerId),
				// Prisma применяет take к каждому корню отдельно — без N+1
				replies: {
					where: { status: { in: statuses } },
					orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
					take: query.repliesTake,
					select: commentSelect(query.viewerId),
				},
			},
		});
		return rows.map(({ replies, ...root }) => ({
			root: toRecord(root as CommentRow),
			replies: (replies as CommentRow[]).map(toRecord),
		}));
	}

	public async listReplies(query: RepliesQuery): Promise<CommentRecord[]> {
		const rows = await this.prisma.lessonComment.findMany({
			where: {
				parentId: query.parentId,
				status: { in: listedStatuses(query) },
				...afterCursor(query.cursor, 'asc'),
			},
			orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
			take: query.take,
			select: commentSelect(query.viewerId),
		});
		return (rows as CommentRow[]).map(toRecord);
	}

	public async createComment(
		data: NewLessonComment,
		notifyUserId: string | null,
	): Promise<string> {
		return this.prisma.$transaction(async (tx) => {
			const { id } = await tx.lessonComment.create({ data, select: { id: true } });
			if (notifyUserId !== null) {
				await tx.notification.create({
					data: {
						userId: notifyUserId,
						type: 'COMMENT_REPLY',
						actorId: data.authorId,
						commentId: id,
						lessonId: data.lessonId,
					},
				});
			}
			return id;
		});
	}

	public async updateCommentBody(
		commentId: string,
		body: string,
		editedAt: Date,
	): Promise<void> {
		await this.prisma.lessonComment.update({
			where: { id: commentId },
			data: { body, editedAt },
		});
	}

	public async updateCommentStatus(
		commentId: string,
		update: { status: CommentStatus; body?: string },
	): Promise<void> {
		// Счётчики ответов и комментариев урока пересчитает триггер на UPDATE OF status
		await this.prisma.lessonComment.update({ where: { id: commentId }, data: update });
	}

	public async setCommentLike(
		commentId: string,
		userId: string,
		liked: boolean,
	): Promise<void> {
		if (liked) {
			await this.prisma.commentLike.createMany({
				data: [{ userId, commentId }],
				skipDuplicates: true,
			});
		} else {
			await this.prisma.commentLike.deleteMany({ where: { userId, commentId } });
		}
	}

	// --- Уведомления ---

	public async listNotifications(query: NotificationsQuery): Promise<NotificationRecord[]> {
		const rows = await this.prisma.notification.findMany({
			where: {
				...deliverableNotifications(query.userId),
				...afterCursor(query.cursor, 'desc'),
			},
			// Индекс (userId, readAt, createdAt DESC) покрывает и этот порядок
			orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
			take: query.take,
			select: {
				id: true,
				userId: true,
				type: true,
				actorId: true,
				commentId: true,
				lessonId: true,
				readAt: true,
				createdAt: true,
				actor: AUTHOR_SELECT,
				lesson: {
					select: {
						id: true,
						sequenceOrder: true,
						title: true,
						course: { select: { slug: true } },
					},
				},
				comment: { select: { id: true, body: true } },
			},
		});
		return rows.flatMap(({ actor, lesson, comment, ...notification }) =>
			comment
				? [
						{
							notification,
							actor: toAuthor(actor as AuthorRow | null),
							lesson: {
								id: lesson.id,
								number: lesson.sequenceOrder,
								title: lesson.title,
								courseSlug: lesson.course.slug,
							},
							commentId: comment.id,
							commentBody: comment.body,
						},
					]
				: [],
		);
	}

	public async countUnreadNotifications(userId: string): Promise<number> {
		return this.prisma.notification.count({
			where: { ...deliverableNotifications(userId), readAt: null },
		});
	}

	public async markNotificationsRead(
		userId: string,
		notificationId: string | null,
		readAt: Date,
	): Promise<void> {
		await this.prisma.notification.updateMany({
			where: {
				userId,
				readAt: null,
				...(notificationId === null ? {} : { id: notificationId }),
			},
			data: { readAt },
		});
	}

	// --- «Понравилось» в профиле ---

	public async listLikedLessons(
		userId: string,
		take: number,
	): Promise<LikedList<LikedLessonView>> {
		// PK (userId, lessonId) начинается с userId: выборка «лайки пользователя» — по индексу
		const where = { userId, lesson: { course: { isPublished: true } } };
		const [rows, total] = await Promise.all([
			this.prisma.lessonLike.findMany({
				where,
				orderBy: [{ createdAt: 'desc' }, { lessonId: 'asc' }],
				take,
				select: {
					createdAt: true,
					lesson: {
						select: {
							id: true,
							sequenceOrder: true,
							title: true,
							durationSeconds: true,
							course: { select: { slug: true, title: true } },
							section: { select: { orderIndex: true, lessonFrom: true } },
						},
					},
				},
			}),
			this.prisma.lessonLike.count({ where }),
		]);
		return {
			total,
			items: rows.map(({ createdAt, lesson }) => ({
				id: lesson.id,
				number: lesson.sequenceOrder,
				title: lesson.title,
				durationSeconds: lesson.durationSeconds,
				courseSlug: lesson.course.slug,
				courseTitle: lesson.course.title,
				// Модуль — секция с диапазоном уроков; секция без диапазона модулем не считается
				moduleNumber:
					lesson.section && lesson.section.lessonFrom !== null
						? formatModuleNumber(lesson.section.orderIndex)
						: null,
				likedAt: createdAt,
			})),
		};
	}

	public async listLikedArticles(
		userId: string,
		take: number,
	): Promise<LikedList<LikedArticleView>> {
		const where = { userId, article: { status: 'PUBLISHED' as const } };
		const [rows, total] = await Promise.all([
			this.prisma.articleLike.findMany({
				where,
				orderBy: [{ createdAt: 'desc' }, { articleId: 'asc' }],
				take,
				select: {
					createdAt: true,
					article: {
						select: {
							id: true,
							title: true,
							kind: true,
							kindNumber: true,
							readingTimeMinutes: true,
						},
					},
				},
			}),
			this.prisma.articleLike.count({ where }),
		]);
		return {
			total,
			items: rows.map(({ createdAt, article }) => ({
				id: article.id,
				title: article.title,
				code:
					article.kind && article.kindNumber !== null
						? formatArticleCode({
								kind: article.kind,
								kindNumber: article.kindNumber,
							})
						: null,
				kind: article.kind,
				readingTimeMinutes: article.readingTimeMinutes,
				likedAt: createdAt,
			})),
		};
	}
}
