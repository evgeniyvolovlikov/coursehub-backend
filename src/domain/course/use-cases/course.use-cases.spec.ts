import {
	InvalidModuleRangesException,
	LessonModuleMismatchException,
	LessonOutsideModulesException,
} from '@domain/shared/curriculum';
import { SYLLABUS_MODULES } from '@domain/shared/curriculum/syllabus';
import { AuthenticationRequiredException } from '@domain/shared/domain-exception';

import { InMemoryCourseRepository } from '../__fixtures__/in-memory-course.repository';
import {
	COURSE_ID,
	createSyllabusCourse,
	moduleId,
} from '../__fixtures__/syllabus-course.fixture';
import type { CourseSkeletonEntity, LessonEntity } from '../entities/course.entity';
import { CourseAccessDeniedException } from '../exceptions/course-access-denied.exception';
import { CourseAlreadyExistsException } from '../exceptions/course-already-exists.exception';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import { CourseSectionAlreadyExistsException } from '../exceptions/course-section-already-exists.exception';
import { CourseSectionIsModuleException } from '../exceptions/course-section-is-module.exception';
import { CourseSectionNotFoundException } from '../exceptions/course-section-not-found.exception';
import { LessonNotFoundException } from '../exceptions/lesson-not-found.exception';
import { LessonNumberTakenException } from '../exceptions/lesson-number-taken.exception';
import { CreateCourseSectionUseCase } from './create-course-section.use-case';
import { CreateCourseUseCase } from './create-course.use-case';
import { CreateLessonUseCase } from './create-lesson.use-case';
import { DeleteCourseSectionUseCase } from './delete-course-section.use-case';
import { DeleteCourseUseCase } from './delete-course.use-case';
import { DeleteLessonUseCase } from './delete-lesson.use-case';
import { GetCourseProgressUseCase } from './get-course-progress.use-case';
import { GetCourseSkeletonUseCase } from './get-course-skeleton.use-case';
import { GetLessonDetailUseCase } from './get-lesson-detail.use-case';
import { ReplaceModuleRangesUseCase } from './replace-module-ranges.use-case';
import { ToggleLessonProgressUseCase } from './toggle-lesson-progress.use-case';
import { UpdateCourseSectionUseCase } from './update-course-section.use-case';
import { UpdateCourseUseCase } from './update-course.use-case';
import { UpdateLessonUseCase } from './update-lesson.use-case';

// Санитайзер тянет jsdom (ESM). Здесь важно, что use case его вызывает, а не как он чистит HTML:
// сам санитайзер проверяется отдельно
jest.mock('@shared/utils/html-sanitizer.util', () => ({
	sanitizeHtml: (html: string): string => html.replace(/<script>.*?<\/script>/g, ''),
}));

const USER = 'user-1';
const SLUG = 'regression-course';

function syllabusModule(index: number): (typeof SYLLABUS_MODULES)[number] {
	const module = SYLLABUS_MODULES[index];
	if (!module) throw new Error(`В силлабусе нет модуля #${index}`);
	return module;
}

const M1 = syllabusModule(0);
const M2 = syllabusModule(1);

type LessonInput = Omit<LessonEntity, 'id' | 'courseId' | 'createdAt' | 'updatedAt'>;

function lessonInput(sequenceOrder: number, extra: Partial<LessonInput> = {}): LessonInput {
	return {
		sectionId: null,
		sequenceOrder,
		title: `Урок ${sequenceOrder}`,
		description: null,
		block: null,
		videoUrl: null,
		durationSeconds: 0,
		isFree: true,
		hasCodeEditor: false,
		...extra,
	};
}

/** Курс без уроков: модули с диапазонами силлабуса */
const emptyCourse = (): InMemoryCourseRepository => createSyllabusCourse({ lessons: [] });

function draft(repo: InMemoryCourseRepository): void {
	const course = repo.courses.get(COURSE_ID);
	if (course) course.isPublished = false;
}

function paid(repo: InMemoryCourseRepository, lessonId: string): void {
	const lesson = repo.lessons.get(lessonId);
	if (lesson) lesson.isFree = false;
}

describe('CreateCourseUseCase', () => {
	it('создаёт курс', async () => {
		const repo = new InMemoryCourseRepository();
		const course = await new CreateCourseUseCase(repo).execute({
			slug: 'new',
			title: 'Новый',
			description: '',
			isPublished: false,
		});
		expect(repo.courses.get(course.id)?.slug).toBe('new');
	});

	it('слаг занят → 409', async () => {
		const repo = emptyCourse();
		await expect(
			new CreateCourseUseCase(repo).execute({
				slug: SLUG,
				title: 'Дубль',
				description: '',
				isPublished: false,
			}),
		).rejects.toBeInstanceOf(CourseAlreadyExistsException);
	});
});

describe('UpdateCourseUseCase', () => {
	it('нет курса → 404', async () => {
		await expect(
			new UpdateCourseUseCase(new InMemoryCourseRepository()).execute('x', {}),
		).rejects.toBeInstanceOf(CourseNotFoundException);
	});

	it('новый слаг занят другим курсом → 409', async () => {
		const repo = emptyCourse();
		repo.addCourse('other', 'other');
		await expect(
			new UpdateCourseUseCase(repo).execute(COURSE_ID, { slug: 'other' }),
		).rejects.toBeInstanceOf(CourseAlreadyExistsException);
	});

	it('обновляет поля, тот же слаг не считается конфликтом', async () => {
		const repo = emptyCourse();
		const course = await new UpdateCourseUseCase(repo).execute(COURSE_ID, {
			slug: SLUG,
			title: 'Учебный проект',
		});
		expect(course.title).toBe('Учебный проект');
	});
});

describe('DeleteCourseUseCase', () => {
	it('удаляет курс', async () => {
		const repo = emptyCourse();
		await new DeleteCourseUseCase(repo).execute(COURSE_ID);
		expect(repo.courses.has(COURSE_ID)).toBe(false);
	});

	it('нет курса → 404', async () => {
		await expect(
			new DeleteCourseUseCase(new InMemoryCourseRepository()).execute('x'),
		).rejects.toBeInstanceOf(CourseNotFoundException);
	});
});

describe('секции', () => {
	it('новая секция создаётся без диапазона, порядок по умолчанию 0', async () => {
		const repo = emptyCourse();
		const section = await new CreateCourseSectionUseCase(repo).execute(COURSE_ID, {
			title: 'Бонус',
			slug: 'bonus',
		});
		expect(section).toMatchObject({ orderIndex: 0, lessonFrom: null, lessonTo: null });
	});

	it('создание: нет курса → 404, слаг занят → 409', async () => {
		const repo = emptyCourse();
		const useCase = new CreateCourseSectionUseCase(repo);
		await expect(useCase.execute('x', { title: 'a', slug: 'a' })).rejects.toBeInstanceOf(
			CourseNotFoundException,
		);
		await expect(
			useCase.execute(COURSE_ID, { title: 'a', slug: moduleId(1) }),
		).rejects.toBeInstanceOf(CourseSectionAlreadyExistsException);
	});

	it('модуль удалить нельзя, обычную секцию — можно', async () => {
		const repo = emptyCourse();
		repo.addSection(COURSE_ID, 'bonus', 99);
		const useCase = new DeleteCourseSectionUseCase(repo);

		await expect(useCase.execute(moduleId(1))).rejects.toBeInstanceOf(
			CourseSectionIsModuleException,
		);
		await useCase.execute('bonus');
		expect(repo.sections.has('bonus')).toBe(false);
		await expect(useCase.execute('bonus')).rejects.toBeInstanceOf(
			CourseSectionNotFoundException,
		);
	});

	it('обновление: нет секции → 404, чужой слаг → 409', async () => {
		const repo = emptyCourse();
		const useCase = new UpdateCourseSectionUseCase(repo);
		await expect(useCase.execute('x', { title: 'a' })).rejects.toBeInstanceOf(
			CourseSectionNotFoundException,
		);
		await expect(
			useCase.execute(moduleId(1), { slug: moduleId(2) }),
		).rejects.toBeInstanceOf(CourseSectionAlreadyExistsException);
	});

	it('обновление меняет только переданные поля', async () => {
		const repo = emptyCourse();
		const section = await new UpdateCourseSectionUseCase(repo).execute(moduleId(1), {
			title: 'Старт',
		});
		expect(section).toMatchObject({ title: 'Старт', slug: moduleId(1), orderIndex: 1 });
	});

	it('модуль нельзя переставить так, что порядок модулей разойдётся с уроками', async () => {
		const repo = emptyCourse();
		await expect(
			new UpdateCourseSectionUseCase(repo).execute(moduleId(1), { orderIndex: 5 }),
		).rejects.toBeInstanceOf(InvalidModuleRangesException);
	});

	it('обычную секцию можно переставить свободно', async () => {
		const repo = emptyCourse();
		repo.addSection(COURSE_ID, 'bonus', 99);
		const section = await new UpdateCourseSectionUseCase(repo).execute('bonus', {
			orderIndex: 3,
		});
		expect(section.orderIndex).toBe(3);
	});
});

describe('CreateLessonUseCase: модуль вычисляется по номеру', () => {
	it.each([M1, M2])('урок $lessonFrom попадает в модуль $orderIndex', async (module) => {
		const repo = emptyCourse();
		const lesson = await new CreateLessonUseCase(repo).execute(
			COURSE_ID,
			lessonInput(module.lessonFrom),
		);
		expect(lesson.sectionId).toBe(moduleId(module.orderIndex));
	});

	it('явно переданный правильный модуль принимается', async () => {
		const repo = emptyCourse();
		const lesson = await new CreateLessonUseCase(repo).execute(
			COURSE_ID,
			lessonInput(M1.lessonTo, { sectionId: moduleId(M1.orderIndex) }),
		);
		expect(lesson.sectionId).toBe(moduleId(M1.orderIndex));
	});

	it('чужой модуль → 400, вручную модуль не выбрать', async () => {
		const repo = emptyCourse();
		await expect(
			new CreateLessonUseCase(repo).execute(
				COURSE_ID,
				lessonInput(M1.lessonFrom, { sectionId: moduleId(M2.orderIndex) }),
			),
		).rejects.toBeInstanceOf(LessonModuleMismatchException);
	});

	it('номер вне всех модулей → 400', async () => {
		const repo = emptyCourse();
		await expect(
			new CreateLessonUseCase(repo).execute(COURSE_ID, lessonInput(10_000)),
		).rejects.toBeInstanceOf(LessonOutsideModulesException);
	});

	it('у курса нет диапазонов: урок без модуля, присланный sectionId игнорируется', async () => {
		const repo = createSyllabusCourse({ withRanges: false, lessons: [] });
		const lesson = await new CreateLessonUseCase(repo).execute(
			COURSE_ID,
			lessonInput(1, { sectionId: moduleId(2) }),
		);
		expect(lesson.sectionId).toBeNull();
	});

	it('номер занят → 409, нет курса → 404', async () => {
		const repo = createSyllabusCourse({ lessons: [1] });
		const useCase = new CreateLessonUseCase(repo);
		await expect(useCase.execute(COURSE_ID, lessonInput(1))).rejects.toBeInstanceOf(
			LessonNumberTakenException,
		);
		await expect(useCase.execute('x', lessonInput(2))).rejects.toBeInstanceOf(
			CourseNotFoundException,
		);
	});

	it('HTML урока проходит через санитайзер', async () => {
		const repo = emptyCourse();
		const lesson = await new CreateLessonUseCase(repo).execute(
			COURSE_ID,
			lessonInput(1, {
				block: {
					type: 'TEXT',
					data: { format: 'HTML', content: '<p>ok</p><script>alert(1)</script>' },
				},
			}),
		);
		expect(lesson.block?.data.content).toBe('<p>ok</p>');
	});
});

describe('UpdateLessonUseCase', () => {
	it('смена номера переносит урок в модуль нового номера', async () => {
		const repo = createSyllabusCourse({ lessons: [M1.lessonFrom] });
		const lesson = await new UpdateLessonUseCase(repo).execute(`lesson-${M1.lessonFrom}`, {
			sequenceOrder: M2.lessonFrom,
		});
		expect(lesson.sectionId).toBe(moduleId(M2.orderIndex));
	});

	it('исправляет рассинхрон модуля при любом обновлении', async () => {
		const repo = createSyllabusCourse({ lessons: [1] });
		const stale = repo.lessons.get('lesson-1');
		if (stale) stale.sectionId = moduleId(M2.orderIndex);
		const lesson = await new UpdateLessonUseCase(repo).execute('lesson-1', {
			title: 'Новый',
		});
		expect(lesson.sectionId).toBe(moduleId(M1.orderIndex));
	});

	it('номер занят другим уроком → 409, нет урока → 404', async () => {
		const repo = createSyllabusCourse({ lessons: [1, 2] });
		const useCase = new UpdateLessonUseCase(repo);
		await expect(useCase.execute('lesson-1', { sequenceOrder: 2 })).rejects.toBeInstanceOf(
			LessonNumberTakenException,
		);
		await expect(useCase.execute('x', {})).rejects.toBeInstanceOf(LessonNotFoundException);
	});

	it('блок санитизируется, null очищает его', async () => {
		const repo = createSyllabusCourse({ lessons: [1] });
		const useCase = new UpdateLessonUseCase(repo);
		const cleaned = await useCase.execute('lesson-1', {
			block: { type: 'TEXT', data: { format: 'HTML', content: 'a<script>x</script>' } },
		});
		expect(cleaned.block?.data.content).toBe('a');
		expect((await useCase.execute('lesson-1', { block: null })).block).toBeNull();
	});
});

describe('DeleteLessonUseCase', () => {
	it('удаляет урок, повторно → 404', async () => {
		const repo = createSyllabusCourse({ lessons: [1] });
		const useCase = new DeleteLessonUseCase(repo);
		await useCase.execute('lesson-1');
		expect(repo.lessons.has('lesson-1')).toBe(false);
		await expect(useCase.execute('lesson-1')).rejects.toBeInstanceOf(
			LessonNotFoundException,
		);
	});
});

describe('ReplaceModuleRangesUseCase', () => {
	const ranges = (
		modules: readonly (typeof SYLLABUS_MODULES)[number][],
	): { sectionId: string; lessonFrom: number; lessonTo: number }[] =>
		modules.map((m) => ({
			sectionId: moduleId(m.orderIndex),
			lessonFrom: m.lessonFrom,
			lessonTo: m.lessonTo,
		}));

	it('силлабус: все 6 уроков получают модуль по номеру', async () => {
		const repo = createSyllabusCourse({ withRanges: false });
		const result = await new ReplaceModuleRangesUseCase(repo).execute(
			COURSE_ID,
			ranges(SYLLABUS_MODULES),
		);

		expect(result.modules).toHaveLength(SYLLABUS_MODULES.length);
		expect(result.lessonsReassigned).toBe(repo.lessons.size);
		expect(repo.lessons.size).toBe(6);
		for (const module of SYLLABUS_MODULES) {
			for (let number = module.lessonFrom; number <= module.lessonTo; number++) {
				const lesson = repo.lessons.get(`lesson-${number}`);
				expect(lesson?.sectionId).toBe(moduleId(module.orderIndex));
			}
		}
	});

	it('повторная замена теми же диапазонами ничего не переназначает', async () => {
		const repo = createSyllabusCourse();
		const result = await new ReplaceModuleRangesUseCase(repo).execute(
			COURSE_ID,
			ranges(SYLLABUS_MODULES),
		);
		expect(result.lessonsReassigned).toBe(0);
	});

	it('сдвиг границы между модулями 1 и 2 переносит урок', async () => {
		const repo = createSyllabusCourse();
		const shifted = ranges(SYLLABUS_MODULES).map((r, i) =>
			i === 0
				? { ...r, lessonTo: r.lessonTo - 1 }
				: i === 1
					? { ...r, lessonFrom: r.lessonFrom - 1 }
					: r,
		);
		const result = await new ReplaceModuleRangesUseCase(repo).execute(COURSE_ID, shifted);
		expect(result.lessonsReassigned).toBe(1);
		expect(repo.lessons.get(`lesson-${M1.lessonTo}`)?.sectionId).toBe(
			moduleId(M2.orderIndex),
		);
	});

	it('дыра в диапазонах → 400 со списком проблем, база не меняется', async () => {
		const repo = createSyllabusCourse();
		const withoutSecond = ranges(SYLLABUS_MODULES).filter((_, i) => i !== 1);
		const error = await new ReplaceModuleRangesUseCase(repo)
			.execute(COURSE_ID, withoutSecond)
			.catch((e: unknown) => e);

		expect(error).toBeInstanceOf(InvalidModuleRangesException);
		expect((error as InvalidModuleRangesException).details.length).toBeGreaterThan(0);
		expect(repo.sections.get(moduleId(M2.orderIndex))?.lessonFrom).toBe(M2.lessonFrom);
	});

	it('модуль указан дважды → 400', async () => {
		const repo = createSyllabusCourse();
		const all = ranges(SYLLABUS_MODULES);
		const [first] = all;
		await expect(
			new ReplaceModuleRangesUseCase(repo).execute(
				COURSE_ID,
				first ? [...all, first] : all,
			),
		).rejects.toBeInstanceOf(InvalidModuleRangesException);
	});

	it('урок с номером 0 не может входить в модуль → 400', async () => {
		const repo = createSyllabusCourse({ lessons: [0, 1] });
		await expect(
			new ReplaceModuleRangesUseCase(repo).execute(COURSE_ID, ranges(SYLLABUS_MODULES)),
		).rejects.toBeInstanceOf(InvalidModuleRangesException);
	});

	it('чужая секция → 404, нет курса → 404', async () => {
		const repo = createSyllabusCourse({ lessons: [] });
		const useCase = new ReplaceModuleRangesUseCase(repo);
		await expect(
			useCase.execute(COURSE_ID, [{ sectionId: 'x', lessonFrom: 1, lessonTo: 2 }]),
		).rejects.toBeInstanceOf(CourseSectionNotFoundException);
		await expect(useCase.execute('x', [])).rejects.toBeInstanceOf(CourseNotFoundException);
	});
});

describe('GetLessonDetailUseCase: доступ к уроку', () => {
	const useCase = (repo: InMemoryCourseRepository): GetLessonDetailUseCase =>
		new GetLessonDetailUseCase(repo);

	it('бесплатный урок доступен гостю', async () => {
		const repo = createSyllabusCourse({ lessons: [1] });
		await expect(useCase(repo).execute(SLUG, 'lesson-1')).resolves.toMatchObject({
			id: 'lesson-1',
		});
	});

	it('урок черновика скрыт от всех, кроме админа', async () => {
		const repo = createSyllabusCourse({ lessons: [1] });
		draft(repo);
		await expect(useCase(repo).execute(SLUG, 'lesson-1', USER)).rejects.toBeInstanceOf(
			LessonNotFoundException,
		);
		await expect(
			useCase(repo).execute(SLUG, 'lesson-1', USER, 'ADMIN'),
		).resolves.toBeDefined();
	});

	it('урок другого курса или неизвестный курс → 404', async () => {
		const repo = createSyllabusCourse({ lessons: [1] });
		repo.addCourse('other', 'other');
		await expect(useCase(repo).execute('other', 'lesson-1')).rejects.toBeInstanceOf(
			LessonNotFoundException,
		);
		await expect(useCase(repo).execute('nope', 'lesson-1')).rejects.toBeInstanceOf(
			LessonNotFoundException,
		);
	});

	it('платный урок: гость → 401, без доступа → 403, с доступом → урок', async () => {
		const repo = createSyllabusCourse({ lessons: [1] });
		paid(repo, 'lesson-1');
		await expect(useCase(repo).execute(SLUG, 'lesson-1')).rejects.toBeInstanceOf(
			AuthenticationRequiredException,
		);
		await expect(useCase(repo).execute(SLUG, 'lesson-1', USER)).rejects.toBeInstanceOf(
			CourseAccessDeniedException,
		);
		repo.access.add(`${COURSE_ID}:${USER}`);
		await expect(useCase(repo).execute(SLUG, 'lesson-1', USER)).resolves.toBeDefined();
	});
});

describe('прогресс', () => {
	it('отметка урока переключается туда и обратно', async () => {
		const repo = createSyllabusCourse({ lessons: [1] });
		const toggle = new ToggleLessonProgressUseCase(repo);
		await expect(toggle.execute(USER, 'lesson-1')).resolves.toEqual({ completed: true });
		await expect(toggle.execute(USER, 'lesson-1')).resolves.toEqual({ completed: false });
	});

	it('отметка: нет урока или черновик → 404, платный без доступа → 403', async () => {
		const repo = createSyllabusCourse({ lessons: [1, 2] });
		const toggle = new ToggleLessonProgressUseCase(repo);
		await expect(toggle.execute(USER, 'x')).rejects.toBeInstanceOf(LessonNotFoundException);

		paid(repo, 'lesson-2');
		await expect(toggle.execute(USER, 'lesson-2')).rejects.toBeInstanceOf(
			CourseAccessDeniedException,
		);
		await expect(toggle.execute(USER, 'lesson-2', 'ADMIN')).resolves.toEqual({
			completed: true,
		});

		draft(repo);
		await expect(toggle.execute(USER, 'lesson-1')).rejects.toBeInstanceOf(
			LessonNotFoundException,
		);
	});

	it('процент прохождения округляется', async () => {
		const repo = createSyllabusCourse({ lessons: [1, 2, 3] });
		repo.progress.add(`${USER}:lesson-1`);
		const progress = await new GetCourseProgressUseCase(repo).execute(SLUG, USER);
		expect(progress).toMatchObject({
			totalLessons: 3,
			completedLessons: 1,
			percentage: 33,
		});
	});

	it('курс без уроков → 0%, черновик скрыт от студента', async () => {
		const repo = emptyCourse();
		const useCase = new GetCourseProgressUseCase(repo);
		await expect(useCase.execute(SLUG, USER)).resolves.toMatchObject({ percentage: 0 });
		draft(repo);
		await expect(useCase.execute(SLUG, USER)).rejects.toBeInstanceOf(
			CourseNotFoundException,
		);
		await expect(useCase.execute(SLUG, USER, 'ADMIN')).resolves.toBeDefined();
	});
});

describe('GetCourseSkeletonUseCase', () => {
	const block = { type: 'TEXT' as const, data: { format: 'HTML' as const, content: 'x' } };
	const lesson = (
		id: string,
		isFree: boolean,
	): CourseSkeletonEntity['unsectionedLessons'][number] => ({
		id,
		sectionId: null,
		sequenceOrder: 1,
		title: id,
		description: null,
		block,
		durationSeconds: 0,
		isFree,
		hasCodeEditor: false,
		isReady: false,
	});

	function withSkeleton(isPublished = true): InMemoryCourseRepository {
		const repo = emptyCourse();
		const skeleton: CourseSkeletonEntity = {
			id: COURSE_ID,
			slug: SLUG,
			title: SLUG,
			description: '',
			isPublished,
			sections: [
				{
					id: moduleId(1),
					title: 'Модуль 1',
					slug: moduleId(1),
					orderIndex: 1,
					lessonFrom: 1,
					lessonTo: 2,
					lessons: [lesson('free', true), lesson('paid', false)],
				},
			],
			unsectionedLessons: [lesson('loose', false)],
		};
		jest.spyOn(repo, 'findCourseSkeletonBySlug').mockResolvedValue(skeleton);
		return repo;
	}

	it('без доступа содержимое платных уроков скрыто, в том числе вне секций', async () => {
		const course = await new GetCourseSkeletonUseCase(withSkeleton()).execute(SLUG);
		const [section] = course.sections;
		expect(section?.lessons.map((l) => l.block)).toEqual([block, null]);
		expect(course.unsectionedLessons[0]?.block).toBeNull();
	});

	it('с доступом и у админа скелет отдаётся целиком', async () => {
		const repo = withSkeleton();
		repo.access.add(`${COURSE_ID}:${USER}`);
		const course = await new GetCourseSkeletonUseCase(repo).execute(SLUG, USER);
		expect(course.unsectionedLessons[0]?.block).toEqual(block);

		const admin = await new GetCourseSkeletonUseCase(withSkeleton()).execute(
			SLUG,
			'admin',
			'ADMIN',
		);
		expect(admin.unsectionedLessons[0]?.block).toEqual(block);
	});

	it('черновик → 404 для всех, кроме админа', async () => {
		await expect(
			new GetCourseSkeletonUseCase(withSkeleton(false)).execute(SLUG, USER),
		).rejects.toBeInstanceOf(CourseNotFoundException);
		await expect(
			new GetCourseSkeletonUseCase(withSkeleton(false)).execute(SLUG, USER, 'ADMIN'),
		).resolves.toBeDefined();
	});
});
