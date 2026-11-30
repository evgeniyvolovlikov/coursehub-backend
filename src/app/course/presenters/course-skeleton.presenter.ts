import type {
	CourseSkeletonEntity,
	CourseSkeletonLessonEntity,
	CourseSkeletonSectionEntity,
} from '@domain/course/entities/course.entity';
import type {
	ArticleCodeRef,
	LessonArticlesIndex,
} from '@domain/curriculum/entities/curriculum.entity';
import { formatModuleNumber } from '@domain/shared/curriculum';

export type CourseSkeletonLessonResponse = CourseSkeletonLessonEntity & {
	/** Колонка «Статьи» силлабуса: коды статей урока */
	articles: ArticleCodeRef[];
};

export type CourseSkeletonSectionResponse = Omit<CourseSkeletonSectionEntity, 'lessons'> & {
	/** Номер модуля «02»; null — секция не является модулем */
	moduleNumber: string | null;
	lessons: CourseSkeletonLessonResponse[];
};

export type CourseSkeletonResponse = Omit<
	CourseSkeletonEntity,
	'sections' | 'unsectionedLessons'
> & {
	sections: CourseSkeletonSectionResponse[];
	unsectionedLessons: CourseSkeletonLessonResponse[];
};

/** Аддитивно дополняет скелет курса статьями уроков и номерами модулей */
export function presentCourseSkeleton(
	skeleton: CourseSkeletonEntity,
	articlesByLesson: LessonArticlesIndex,
): CourseSkeletonResponse {
	const withArticles = (
		lesson: CourseSkeletonLessonEntity,
	): CourseSkeletonLessonResponse => ({
		...lesson,
		articles: articlesByLesson[lesson.id] ?? [],
	});

	return {
		...skeleton,
		sections: skeleton.sections.map((section) => ({
			...section,
			moduleNumber:
				section.lessonFrom !== null ? formatModuleNumber(section.orderIndex) : null,
			lessons: section.lessons.map(withArticles),
		})),
		unsectionedLessons: skeleton.unsectionedLessons.map(withArticles),
	};
}
