import { Module } from '@nestjs/common';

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
import { COURSE_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaCourseRepository } from '@infrastructure/course/repositories/prisma-course.repository';

import { provideUseCase } from '../app.providers';
import { CurriculumModule } from '../curriculum/curriculum.module';
import { CourseController } from './course.controller';

@Module({
	// CurriculumModule: колонка «Статьи» для уроков в скелете курса
	imports: [CurriculumModule],
	controllers: [CourseController],
	providers: [
		{ provide: COURSE_REPOSITORY_TOKEN, useClass: PrismaCourseRepository },
		provideUseCase(GetCourseSkeletonUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(ListCoursesUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(AcquireDemoCourseUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(CourseManagementPolicy, COURSE_REPOSITORY_TOKEN),
		provideUseCase(ModerateCourseUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(CreateCourseSectionUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(UpdateCourseSectionUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(DeleteCourseSectionUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(ReplaceModuleRangesUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(GetLessonDetailUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(ToggleLessonProgressUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(CreateLessonUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(UpdateLessonUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(DeleteLessonUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(CreateCourseUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(UpdateCourseUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(DeleteCourseUseCase, COURSE_REPOSITORY_TOKEN),
		provideUseCase(GetCourseProgressUseCase, COURSE_REPOSITORY_TOKEN),
	],
})
export class CourseModule {}
