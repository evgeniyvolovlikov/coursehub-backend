import type { ModuleRangeInput } from '@domain/course/entities/course.entity';
import type { ICourseRepository } from '@domain/course/repositories/course.repository.interface';
import { CreateCourseSectionUseCase } from '@domain/course/use-cases/create-course-section.use-case';
import { CreateCourseUseCase } from '@domain/course/use-cases/create-course.use-case';
import { CreateLessonUseCase } from '@domain/course/use-cases/create-lesson.use-case';
import { ReplaceModuleRangesUseCase } from '@domain/course/use-cases/replace-module-ranges.use-case';
import { UpdateCourseUseCase } from '@domain/course/use-cases/update-course.use-case';

interface DemoCourse {
	slug: string;
	title: string;
	description: string;
	isPublished: boolean;
	priceMinor: number;
	modules: readonly {
		title: string;
		slug: string;
		lessons: readonly { title: string; content: string }[];
	}[];
}

const lessonContent = [
	'## Конспект урока',
	'',
	'Здесь будет ваш учебный материал.',
	'',
	'## Практическое задание',
	'',
	'Здесь будет задание для самостоятельной работы.',
].join('\n');

/** Универсальное наполнение CourseHub. Слаги совпадают с локальным frontend demo. */
export const DEMO_COURSES: readonly DemoCourse[] = [
	{
		slug: 'demo-project-management',
		title: 'Название вашего курса',
		description: 'Здесь будет описание вашего курса и результатов обучения.',
		isPublished: true,
		priceMinor: 199_000,
		modules: [
			{
				title: 'Название первого раздела',
				slug: 'first-section',
				lessons: [
					{ title: 'Название урока 1', content: lessonContent },
					{ title: 'Название урока 2', content: lessonContent },
				],
			},
			{
				title: 'Название второго раздела',
				slug: 'second-section',
				lessons: [
					{ title: 'Название урока 3', content: lessonContent },
					{ title: 'Название урока 4', content: lessonContent },
				],
			},
		],
	},
	{
		slug: 'demo-product-thinking',
		title: 'Черновик вашего курса',
		description: 'Заготовка для проверки редактора учебной программы.',
		isPublished: false,
		priceMinor: 0,
		modules: [
			{
				title: 'Название раздела',
				slug: 'basics',
				lessons: [
					{ title: 'Название урока 1', content: lessonContent },
					{ title: 'Название урока 2', content: lessonContent },
				],
			},
		],
	},
];

/** Только новые курсы: существующие записи и пользовательские правки не изменяются. */
export async function seedDemoCourses(
	repository: ICourseRepository,
	ownerId: string,
): Promise<{ created: string[]; skipped: string[] }> {
	const created: string[] = [];
	const skipped: string[] = [];
	const createCourse = new CreateCourseUseCase(repository);
	const createSection = new CreateCourseSectionUseCase(repository);
	const replaceRanges = new ReplaceModuleRangesUseCase(repository);
	const createLesson = new CreateLessonUseCase(repository);
	const updateCourse = new UpdateCourseUseCase(repository);

	for (const definition of DEMO_COURSES) {
		if (await repository.findCourseBySlug(definition.slug)) {
			skipped.push(definition.slug);
			continue;
		}

		const course = await createCourse.execute({
			slug: definition.slug,
			title: definition.title,
			description: definition.description,
			ownerId,
			priceMinor: definition.priceMinor,
			isPublished: false,
		});
		let nextNumber = 1;
		const ranges: ModuleRangeInput[] = [];
		for (const [orderIndex, module] of definition.modules.entries()) {
			const section = await createSection.execute(course.id, {
				title: module.title,
				slug: module.slug,
				orderIndex,
			});
			ranges.push({
				sectionId: section.id,
				lessonFrom: nextNumber,
				lessonTo: nextNumber + module.lessons.length - 1,
			});
			nextNumber += module.lessons.length;
		}

		await replaceRanges.execute(course.id, ranges);
		let sequenceOrder = 1;
		for (const module of definition.modules) {
			for (const lesson of module.lessons) {
				await createLesson.execute(course.id, {
					sequenceOrder: sequenceOrder++,
					sectionId: null,
					title: lesson.title,
					description: 'Здесь будет краткое описание вашего урока.',
					videoUrl: null,
					block: {
						type: 'TEXT',
						data: { format: 'MARKDOWN', content: lesson.content },
					},
					durationSeconds: 300,
					isFree: true,
					hasCodeEditor: false,
				});
			}
		}
		if (definition.isPublished) {
			await updateCourse.execute(course.id, { isPublished: true });
		}
		created.push(course.slug);
	}

	return { created, skipped };
}
