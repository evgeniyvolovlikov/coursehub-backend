import { sanitizeHtml } from '@shared/utils/html-sanitizer.util';

import type { ArticleInput } from '../entities/article.entity';

export function sanitizeArticlePayload<T extends ArticleInput | Partial<ArticleInput>>(
	data: T,
): T {
	const result = { ...data };

	if (result.leadText) {
		result.leadText = sanitizeHtml(result.leadText);
	}
	if (result.description) {
		result.description = sanitizeHtml(result.description);
	}

	if (result.blocks) {
		result.blocks = result.blocks.map((block) => {
			switch (block.type) {
				case 'TEXT':
					if (
						block.data?.['format'] === 'HTML' &&
						typeof block.data['content'] === 'string'
					) {
						return {
							...block,
							data: {
								...block.data,
								content: sanitizeHtml(block.data['content']),
							},
						};
					}
					return block;

				case 'NOTE':
					if (typeof block.data?.['text'] === 'string') {
						return {
							...block,
							data: { ...block.data, text: sanitizeHtml(block.data['text']) },
						};
					}
					return block;

				case 'COMPLEXITY':
					if (typeof block.data?.['description'] === 'string') {
						return {
							...block,
							data: {
								...block.data,
								description: sanitizeHtml(block.data['description']),
							},
						};
					}
					return block;

				case 'FEATURES':
					return {
						...block,
						data: {
							...block.data,
							items: Array.isArray(block.data?.['items'])
								? (block.data['items'] as Record<string, unknown>[]).map(
										(item) => ({
											...item,
											description:
												typeof item['description'] === 'string'
													? sanitizeHtml(item['description'])
													: '',
										}),
									)
								: [],
						},
					};

				case 'CODE':
				case 'IMAGE':
				default:
					return block;
			}
		});
	}

	return result;
}
