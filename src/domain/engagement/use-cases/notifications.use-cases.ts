import type {
	CommentPage,
	EngagementActor,
	NotificationView,
	UnreadNotificationsCount,
} from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import {
	COMMENT_FEED,
	clampPageSize,
	decodeCommentCursor,
	encodeCommentCursor,
	toPage,
} from '../utils/comment-feed';
import { toNotificationView } from '../utils/notification-view';
import type { CommentPageRequest } from './list-lesson-comments.use-case';

/**
 * Уведомления «вам ответили» (колокольчик). Только свои: userId берётся из токена,
 * чужие уведомления недоступны ни для чтения, ни для отметки.
 */

/** Список, новые сверху; курсор — как у ленты комментариев */
export class ListNotificationsUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		actor: EngagementActor,
		request: CommentPageRequest = {},
	): Promise<CommentPage<NotificationView>> {
		const take = clampPageSize(request.limit, COMMENT_FEED.ROOTS_PER_PAGE);
		const records = await this.repository.listNotifications({
			userId: actor.id,
			cursor: decodeCommentCursor(request.cursor),
			take: take + 1,
		});
		const page = toPage(records, take, (record) =>
			encodeCommentCursor(record.notification),
		);
		return { items: page.items.map(toNotificationView), nextCursor: page.nextCursor };
	}
}

/** Число на колокольчике: клиент опрашивает его раз в минуту */
export class GetUnreadNotificationsCountUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(actor: EngagementActor): Promise<UnreadNotificationsCount> {
		return { unreadCount: await this.repository.countUnreadNotifications(actor.id) };
	}
}

/**
 * Прочитано: одно (notificationId) или все (null). Идемпотентно: чужой или уже
 * прочитанный id ничего не меняет. Ответ — свежий счётчик для колокольчика.
 */
export class MarkNotificationsReadUseCase {
	public constructor(
		private readonly repository: IEngagementRepository,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(
		actor: EngagementActor,
		notificationId: string | null,
	): Promise<UnreadNotificationsCount> {
		await this.repository.markNotificationsRead(actor.id, notificationId, this.now());
		return { unreadCount: await this.repository.countUnreadNotifications(actor.id) };
	}
}
