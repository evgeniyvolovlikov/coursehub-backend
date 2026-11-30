import type { EngagementActor, MyLikesView } from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';

/**
 * Сколько последних лайков каждого типа отдаём в профиль. Блок «Понравилось» —
 * быстрый возврат к материалам, а не архив: общее число приходит отдельно (total).
 */
export const MY_LIKES_LIMIT = 50;

/**
 * «Понравилось» в профиле: лайкнутые видеоуроки и статьи. Только свои — пользователь
 * из токена. Снятый лайк, неопубликованный курс или статья в список не попадают.
 */
export class ListMyLikesUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(actor: EngagementActor): Promise<MyLikesView> {
		const [lessons, articles] = await Promise.all([
			this.repository.listLikedLessons(actor.id, MY_LIKES_LIMIT),
			this.repository.listLikedArticles(actor.id, MY_LIKES_LIMIT),
		]);
		return { lessons, articles };
	}
}
