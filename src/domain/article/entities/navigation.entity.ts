import type { BaseEntity } from '@domain/shared/base-entity';

export interface SectionEntity extends BaseEntity {
	title: string;
	orderIndex: number;
}

export interface CategoryEntity extends BaseEntity {
	title: string;
	sectionId: string;
	orderIndex: number;
}
