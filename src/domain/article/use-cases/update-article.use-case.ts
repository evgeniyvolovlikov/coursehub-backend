import { formatArticleCode } from '@domain/shared/curriculum';
import type { UserRole } from '@domain/user/entities/user.entity';

import type { ArticleEntity, ArticleUpdateInput } from '../entities/article.entity';
import { AccessDeniedException } from '../exceptions/access-denied.exception';
import { ArticleAlreadyExistsException } from '../exceptions/article-already-exists.exception';
import { ArticleCodeAlreadyExistsException } from '../exceptions/article-code-already-exists.exception';
import { ArticleNotFoundException } from '../exceptions/article-not-found.exception';
import { CategoryNotFoundException } from '../exceptions/category-not-found.exception';
import type { IArticleRepository } from '../repositories/article.repository.interface';
import {
	isSameArticleCode,
	resolveArticleCode,
	toArticleCode,
} from '../utils/article-code.policy';
import { sanitizeArticlePayload } from '../utils/article-sanitizer.util';

export class UpdateArticleUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(
		id: string,
		data: ArticleUpdateInput, // доменный тип вместо UpdateArticleDto из @app
		userId: string,
		userRole: UserRole,
	): Promise<ArticleEntity> {
		const article = await this.articleRepository.findById(id);
		if (!article) throw new ArticleNotFoundException(id);

		if (article.authorId !== userId && userRole !== 'ADMIN') {
			throw new AccessDeniedException();
		}

		// Предпроверки дают понятную ошибку; гонку между проверкой и записью закрывает
		// уникальный индекс в БД (P2002 → 409 в DomainExceptionFilter)
		if (data.slug && data.slug !== article.slug) {
			const taken = await this.articleRepository.findBySlug(data.slug);
			if (taken) throw new ArticleAlreadyExistsException(data.slug);
		}

		if (data.categoryId && data.categoryId !== article.categoryId) {
			const category = await this.articleRepository.findCategoryById(data.categoryId);
			if (!category) throw new CategoryNotFoundException(data.categoryId);
		}

		const payload: ArticleUpdateInput = { ...data };

		if (data.kind !== undefined || data.kindNumber !== undefined) {
			// Патч кода накладывается на текущий: можно сменить только номер (Гл-08 → Гл-09)
			const codeFields = resolveArticleCode(article, data);
			const code = toArticleCode(codeFields);
			if (code && !isSameArticleCode(codeFields, article)) {
				const owner = await this.articleRepository.findByCode(code);
				if (owner && owner.id !== id) {
					throw new ArticleCodeAlreadyExistsException(formatArticleCode(code));
				}
			}
			payload.kind = codeFields.kind;
			payload.kindNumber = codeFields.kindNumber;
		}

		return this.articleRepository.update(id, sanitizeArticlePayload(payload));
	}
}
