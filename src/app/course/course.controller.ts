import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	NotFoundException,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Put,
	UseGuards,
} from '@nestjs/common';
import {
	ApiBadRequestResponse,
	ApiBearerAuth,
	ApiConflictResponse,
	ApiCreatedResponse,
	ApiForbiddenResponse,
	ApiNoContentResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
} from '@nestjs/swagger';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import { Public } from '@app/auth/decorators/public.decorator';
import { Roles } from '@app/auth/decorators/roles.decorator';
import { OptionalJwtAuthGuard } from '@app/auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '@app/auth/guards/roles.guard';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type {
	CourseEntity,
	CourseListItem,
	CourseProgressEntity,
	CourseSectionEntity,
	LessonDetailEntity,
	LessonEntity,
	ReplaceModuleRangesResult,
} from '@domain/course/entities/course.entity';
import { AcquireDemoCourseUseCase } from '@domain/course/use-cases/acquire-demo-course.use-case';
import { CreateCourseSectionUseCase } from '@domain/course/use-cases/create-course-section.use-case';
import { CreateCourseUseCase } from '@domain/course/use-cases/create-course.use-case';
import { CreateLessonUseCase } from '@domain/course/use-cases/create-lesson.use-case';
import { DeleteCourseSectionUseCase } from '@domain/course/use-cases/delete-course-section.use-case';
import { DeleteCourseUseCase } from '@domain/course/use-cases/delete-course.use-case';
import { DeleteLessonUseCase } from '@domain/course/use-cases/delete-lesson.use-case';
import { GetCourseProgressUseCase } from '@domain/course/use-cases/get-course-progress.use-case';
import { GetCourseSkeletonUseCase } from '@domain/course/use-cases/get-course-skeleton.use-case';
import { GetLessonDetailUseCase } from '@domain/course/use-cases/get-lesson-detail.use-case';
import { ListCoursesUseCase } from '@domain/course/use-cases/list-courses.use-case';
import { ModerateCourseUseCase } from '@domain/course/use-cases/moderate-course.use-case';
import { ReplaceModuleRangesUseCase } from '@domain/course/use-cases/replace-module-ranges.use-case';
import { ToggleLessonProgressUseCase } from '@domain/course/use-cases/toggle-lesson-progress.use-case';
import { UpdateCourseSectionUseCase } from '@domain/course/use-cases/update-course-section.use-case';
import { UpdateCourseUseCase } from '@domain/course/use-cases/update-course.use-case';
import { UpdateLessonUseCase } from '@domain/course/use-cases/update-lesson.use-case';
import { CourseManagementPolicy } from '@domain/course/utils/course-management.policy';
import { GetCourseLessonArticlesUseCase } from '@domain/curriculum/use-cases/get-course-lesson-articles.use-case';

import { AppConfig } from '@shared/config/app-config.service';

import {
	CreateCourseSectionDto,
	UpdateCourseSectionDto,
} from './dto/manage-course-section.dto';
import { CreateCourseDto, UpdateCourseDto } from './dto/manage-course.dto';
import { CreateLessonDto, UpdateLessonDto } from './dto/manage-lesson.dto';
import { ModerateCourseDto } from './dto/moderate-course.dto';
import { ReplaceModuleRangesDto } from './dto/replace-module-ranges.dto';
import {
	type CourseSkeletonResponse,
	presentCourseSkeleton,
} from './presenters/course-skeleton.presenter';

// JwtAuthGuard глобальный (APP_GUARD): на методах остаётся только RolesGuard / OptionalJwtAuthGuard
@ApiTags('Courses')
@Controller('courses')
export class CourseController {
	public constructor(
		private readonly getCourseSkeletonUseCase: GetCourseSkeletonUseCase,
		private readonly getLessonDetailUseCase: GetLessonDetailUseCase,
		private readonly toggleLessonProgressUseCase: ToggleLessonProgressUseCase,
		private readonly createLessonUseCase: CreateLessonUseCase,
		private readonly updateLessonUseCase: UpdateLessonUseCase,
		private readonly deleteLessonUseCase: DeleteLessonUseCase,
		private readonly createCourseUseCase: CreateCourseUseCase,
		private readonly updateCourseUseCase: UpdateCourseUseCase,
		private readonly deleteCourseUseCase: DeleteCourseUseCase,
		private readonly createCourseSectionUseCase: CreateCourseSectionUseCase,
		private readonly updateCourseSectionUseCase: UpdateCourseSectionUseCase,
		private readonly deleteCourseSectionUseCase: DeleteCourseSectionUseCase,
		private readonly getCourseProgressUseCase: GetCourseProgressUseCase,
		private readonly replaceModuleRangesUseCase: ReplaceModuleRangesUseCase,
		private readonly getCourseLessonArticlesUseCase: GetCourseLessonArticlesUseCase,
		private readonly listCoursesUseCase: ListCoursesUseCase,
		private readonly courseManagement: CourseManagementPolicy,
		private readonly moderateCourseUseCase: ModerateCourseUseCase,
		private readonly acquireDemoCourseUseCase: AcquireDemoCourseUseCase,
		private readonly config: AppConfig,
	) {}

	// --- Lessons ---

	@Get(':slug/lessons/:lessonId')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Get lesson detail',
		description:
			'Returns lesson details. Free lessons are public; paid lessons require course access',
	})
	@ApiOkResponse({ description: 'Lesson detail', type: Object })
	@ApiNotFoundResponse({ description: 'Lesson not found' })
	@ApiForbiddenResponse({ description: 'Course access denied' })
	public async getLesson(
		@Param('slug') slug: string,
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@CurrentUser() user?: JwtPayload,
	): Promise<LessonDetailEntity> {
		return this.getLessonDetailUseCase.execute(slug, lessonId, user?.sub, user?.role);
	}

	@Post('lessons/:id/progress')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Переключить прогресс урока' })
	@ApiOkResponse({
		schema: {
			type: 'object',
			properties: {
				completed: { type: 'boolean', example: true },
			},
		},
	})
	public async toggleLessonProgress(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<{ completed: boolean }> {
		return this.toggleLessonProgressUseCase.execute(user.sub, id, user.role);
	}

	@Post(':courseId/lessons')
	@HttpCode(HttpStatus.CREATED)
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Create lesson',
		description:
			'Creates a new lesson in a course. Модуль урока вычисляется по sequenceOrder ' +
			'и диапазонам модулей курса; sectionId устарел. Course owner (draft) or ADMIN',
	})
	@ApiCreatedResponse({ description: 'Lesson created', type: Object })
	@ApiBadRequestResponse({
		description: 'Номер урока вне модулей или sectionId другого модуля',
	})
	@ApiNotFoundResponse({ description: 'Course or section not found' })
	@ApiConflictResponse({ description: 'Урок с таким номером уже есть в курсе' })
	@ApiForbiddenResponse({ description: 'Course owner (draft) or ADMIN required' })
	public async createLesson(
		@Param('courseId', ParseUUIDPipe) courseId: string,
		@Body() dto: CreateLessonDto,
		@CurrentUser() user: JwtPayload,
	): Promise<LessonEntity> {
		return this.courseManagement.manageCourse(courseId, user.sub, user.role, () =>
			this.createLessonUseCase.execute(courseId, {
				sequenceOrder: dto.sequenceOrder,
				title: dto.title,
				description: dto.description ?? null,
				videoUrl: dto.videoUrl ?? null,
				durationSeconds: dto.durationSeconds ?? 0,
				isFree: dto.isFree ?? false,
				hasCodeEditor: dto.hasCodeEditor ?? false,
				sectionId: dto.sectionId ?? null,
				block: dto.block ?? null,
			}),
		);
	}

	@Patch('lessons/:lessonId')
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Update lesson',
		description:
			'Updates an existing lesson. Смена sequenceOrder переносит урок в модуль ' +
			'по силлабусу; sectionId устарел. Course owner (draft) or ADMIN',
	})
	@ApiOkResponse({ description: 'Lesson updated', type: Object })
	@ApiBadRequestResponse({
		description: 'Номер урока вне модулей или sectionId другого модуля',
	})
	@ApiNotFoundResponse({ description: 'Lesson not found' })
	@ApiConflictResponse({ description: 'Урок с таким номером уже есть в курсе' })
	public async updateLesson(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@Body() dto: UpdateLessonDto,
		@CurrentUser() user: JwtPayload,
	): Promise<LessonEntity> {
		return this.courseManagement.manageLesson(lessonId, user.sub, user.role, () =>
			this.updateLessonUseCase.execute(lessonId, dto),
		);
	}

	@Delete('lessons/:lessonId')
	@HttpCode(HttpStatus.NO_CONTENT)
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Delete lesson',
		description: 'Deletes a lesson. Course owner (draft) or ADMIN',
	})
	@ApiNoContentResponse({ description: 'Lesson deleted' })
	@ApiNotFoundResponse({ description: 'Lesson not found' })
	public async deleteLesson(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@CurrentUser() user: JwtPayload,
	): Promise<void> {
		await this.courseManagement.manageLesson(lessonId, user.sub, user.role, () =>
			this.deleteLessonUseCase.execute(lessonId),
		);
	}

	// --- Courses ---

	@Post()
	@HttpCode(HttpStatus.CREATED)
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Create course',
		description: 'Creates a draft for the current user. Only ADMIN can publish.',
	})
	@ApiCreatedResponse({ description: 'Course created', type: Object })
	@ApiConflictResponse({ description: 'Course with this slug already exists' })
	@ApiForbiddenResponse({ description: 'Course owner (draft) or ADMIN required' })
	public async createCourse(
		@Body() dto: CreateCourseDto,
		@CurrentUser() user: JwtPayload,
	): Promise<CourseEntity> {
		this.courseManagement.assertPublication(dto.isPublished, user.role);
		return this.createCourseUseCase.execute({
			...dto,
			isPublished: dto.isPublished ?? false,
			ownerId: user.sub,
		});
	}

	@Patch(':id')
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Update course',
		description: 'Updates an existing course. Course owner (draft) or ADMIN',
	})
	@ApiOkResponse({ description: 'Course updated', type: Object })
	@ApiNotFoundResponse({ description: 'Course not found' })
	public async updateCourse(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: UpdateCourseDto,
		@CurrentUser() user: JwtPayload,
	): Promise<CourseEntity> {
		return this.courseManagement.manageCourse(id, user.sub, user.role, () => {
			this.courseManagement.assertPublication(dto.isPublished, user.role);
			const { isPublished: _isPublished, ...fields } = dto;
			return this.updateCourseUseCase.execute(id, user.role === 'ADMIN' ? dto : fields);
		});
	}

	@Delete(':id')
	@HttpCode(HttpStatus.NO_CONTENT)
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Delete course',
		description: 'Deletes a course. Course owner (draft) or ADMIN',
	})
	@ApiNoContentResponse({ description: 'Course deleted' })
	@ApiNotFoundResponse({ description: 'Course not found' })
	public async deleteCourse(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<void> {
		await this.courseManagement.manageCourse(id, user.sub, user.role, () =>
			this.deleteCourseUseCase.execute(id),
		);
	}

	@Get()
	@Public()
	@ApiOperation({ summary: 'List published courses' })
	@ApiOkResponse({ description: 'Published course catalog', type: [Object] })
	public async listCourses(): Promise<CourseListItem[]> {
		return this.listCoursesUseCase.published();
	}

	@Get('me/owned')
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'List courses owned by the current user' })
	@ApiOkResponse({ description: 'Owned courses including drafts', type: [Object] })
	public async listOwnedCourses(@CurrentUser() user: JwtPayload): Promise<CourseListItem[]> {
		return this.listCoursesUseCase.owned(user.sub);
	}

	@Get('me/library')
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'List published courses accessible to the current user' })
	public async listLibrary(@CurrentUser() user: JwtPayload): Promise<CourseListItem[]> {
		return this.acquireDemoCourseUseCase.library(user.sub);
	}

	@Post(':id/demo-purchase')
	@HttpCode(HttpStatus.OK)
	@UseGuards(RolesGuard)
	@Roles('USER')
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Simulate course purchase (development/test only, no payment)' })
	public async demoPurchase(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<{ courseId: string; hasAccess: true }> {
		if (this.config.isProduction || !this.config.features.demoPurchase) {
			throw new NotFoundException();
		}
		return this.acquireDemoCourseUseCase.execute(id, user.sub);
	}

	@Get('moderation/pending')
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'List courses awaiting moderation' })
	public async listPendingCourses(): Promise<CourseListItem[]> {
		return this.moderateCourseUseCase.pending();
	}

	@Post(':id/moderation')
	@HttpCode(HttpStatus.OK)
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Submit, withdraw, approve or reject a course' })
	public async moderateCourse(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: ModerateCourseDto,
		@CurrentUser() user: JwtPayload,
	): Promise<CourseEntity> {
		return this.moderateCourseUseCase.execute(id, dto.action, user.sub, user.role);
	}

	@Get(':slug')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Get course skeleton',
		description:
			'Структура курса: sections[].lessons и unsectionedLessons (уроки без секции). ' +
			'Без video URL; содержимое платных уроков скрыто без доступа к курсу. ' +
			'У урока — articles (колонка «Статьи» силлабуса), у модуля — moduleNumber',
	})
	@ApiOkResponse({ description: 'Course skeleton', type: Object })
	@ApiNotFoundResponse({ description: 'Course not found' })
	public async getCourse(
		@Param('slug') slug: string,
		@CurrentUser() user?: JwtPayload,
	): Promise<CourseSkeletonResponse> {
		const skeleton = await this.getCourseSkeletonUseCase.execute(
			slug,
			user?.sub,
			user?.role,
		);
		const articlesByLesson = await this.getCourseLessonArticlesUseCase.execute(
			skeleton.id,
			user?.role === 'ADMIN',
		);
		return presentCourseSkeleton(skeleton, articlesByLesson);
	}

	@Get(':slug/progress')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Get course progress',
		description: 'Returns progress statistics for the authenticated user',
	})
	@ApiOkResponse({
		description: 'Course progress',
		schema: {
			type: 'object',
			properties: {
				courseId: { type: 'string' },
				courseSlug: { type: 'string' },
				courseTitle: { type: 'string' },
				totalLessons: { type: 'number' },
				completedLessons: { type: 'number' },
				percentage: { type: 'number' },
			},
		},
	})
	@ApiNotFoundResponse({ description: 'Course not found' })
	public async getCourseProgress(
		@Param('slug') slug: string,
		@CurrentUser() user: JwtPayload,
	): Promise<CourseProgressEntity> {
		return this.getCourseProgressUseCase.execute(slug, user.sub, user.role);
	}

	// --- Modules (диапазоны уроков секций) ---

	@Put(':courseId/module-ranges')
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Заменить диапазоны уроков модулей',
		description:
			'Полная замена: секции из списка становятся модулями, остальные перестают ими быть. ' +
			'В той же транзакции каждый урок получает модуль по своему номеру. ' +
			'Course owner (draft) or ADMIN',
	})
	@ApiOkResponse({ description: 'Модули и число уроков, сменивших модуль', type: Object })
	@ApiBadRequestResponse({
		description: 'Пересечение, дыра, неверный порядок модулей или урок вне модулей',
	})
	@ApiNotFoundResponse({ description: 'Курс или секция не найдены' })
	@ApiForbiddenResponse({ description: 'Course owner (draft) or ADMIN required' })
	public async replaceModuleRanges(
		@Param('courseId', ParseUUIDPipe) courseId: string,
		@Body() dto: ReplaceModuleRangesDto,
		@CurrentUser() user: JwtPayload,
	): Promise<ReplaceModuleRangesResult> {
		return this.courseManagement.manageCourse(courseId, user.sub, user.role, () =>
			this.replaceModuleRangesUseCase.execute(courseId, dto.modules),
		);
	}

	// --- Course Sections ---

	@Post(':courseId/sections')
	@HttpCode(HttpStatus.CREATED)
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Create course section',
		description: 'Creates a new section in a course. Course owner (draft) or ADMIN',
	})
	@ApiCreatedResponse({ description: 'Section created', type: Object })
	@ApiNotFoundResponse({ description: 'Course not found' })
	@ApiConflictResponse({ description: 'Section with this slug already exists' })
	public async createSection(
		@Param('courseId', ParseUUIDPipe) courseId: string,
		@Body() dto: CreateCourseSectionDto,
		@CurrentUser() user: JwtPayload,
	): Promise<CourseSectionEntity> {
		return this.courseManagement.manageCourse(courseId, user.sub, user.role, () =>
			this.createCourseSectionUseCase.execute(courseId, {
				title: dto.title,
				slug: dto.slug,
				...(dto.orderIndex !== undefined && { orderIndex: dto.orderIndex }),
			}),
		);
	}

	@Patch('sections/:id')
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Update course section',
		description:
			'Updates a course section. Диапазон уроков меняется через PUT module-ranges. ' +
			'Course owner (draft) or ADMIN',
	})
	@ApiOkResponse({ description: 'Section updated', type: Object })
	@ApiBadRequestResponse({ description: 'Новый orderIndex нарушает порядок модулей' })
	@ApiNotFoundResponse({ description: 'Section not found' })
	public async updateSection(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: UpdateCourseSectionDto,
		@CurrentUser() user: JwtPayload,
	): Promise<CourseSectionEntity> {
		return this.courseManagement.manageSection(id, user.sub, user.role, () =>
			this.updateCourseSectionUseCase.execute(id, dto),
		);
	}

	@Delete('sections/:id')
	@HttpCode(HttpStatus.NO_CONTENT)
	@UseGuards(RolesGuard)
	@Roles('USER', 'ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Delete course section',
		description:
			'Deletes a course section. Модуль удалить нельзя (409). Course owner (draft) or ADMIN',
	})
	@ApiNoContentResponse({ description: 'Section deleted' })
	@ApiNotFoundResponse({ description: 'Section not found' })
	@ApiConflictResponse({ description: 'Секция — модуль с диапазоном уроков' })
	public async deleteSection(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<void> {
		await this.courseManagement.manageSection(id, user.sub, user.role, () =>
			this.deleteCourseSectionUseCase.execute(id),
		);
	}
}
