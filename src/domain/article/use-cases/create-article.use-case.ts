import { formatArticleCode } from '@domain/shared/curriculum';

import type { ArticleEntity, ArticleInput } from '../entities/article.entity';
import { ArticleAlreadyExistsException } from '../exceptions/article-already-exists.exception';
import { ArticleCodeAlreadyExistsException } from '../exceptions/article-code-already-exists.exception';
import { CategoryNotFoundException } from '../exceptions/category-not-found.exception';
import type { IArticleRepository } from '../repositories/article.repository.interface';
import { resolveArticleCode, toArticleCode } from '../utils/article-code.policy';
import { sanitizeArticlePayload } from '../utils/article-sanitizer.util';

export class CreateArticleUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(payload: ArticleInput): Promise<ArticleEntity> {
		const existingArticle = await this.articleRepository.findBySlug(payload.slug);
		if (existingArticle) {
			throw new ArticleAlreadyExistsException(payload.slug);
		}

		const category = await this.articleRepository.findCategoryById(payload.categoryId);
		if (!category) {
			throw new CategoryNotFoundException(payload.categoryId);
		}

		const codeFields = resolveArticleCode(null, payload);
		const code = toArticleCode(codeFields);
		// Предпроверка даёт понятную 409; гонку закрывает уникальный индекс (P2002 → 409)
		if (code && (await this.articleRepository.findByCode(code))) {
			throw new ArticleCodeAlreadyExistsException(formatArticleCode(code));
		}

		const sanitizedPayload = sanitizeArticlePayload({ ...payload, ...codeFields });
		return this.articleRepository.create(sanitizedPayload);
	}
}
