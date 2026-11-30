import { ConflictDomainError } from '@domain/shared/domain-exception';

export class SectionNotEmptyException extends ConflictDomainError {
	public constructor(id: string, articlesCount: number) {
		super(
			`В категориях секции "${id}" остались статьи (${articlesCount}). Перенесите или удалите их перед удалением секции.`,
		);
	}
}
