import { ApiProperty } from '@nestjs/swagger';

import { IsIn } from 'class-validator';

import {
	COURSE_MODERATION_ACTIONS,
	type CourseModerationAction,
} from '@domain/course/use-cases/moderate-course.use-case';

export class ModerateCourseDto {
	@ApiProperty({ enum: [...COURSE_MODERATION_ACTIONS] })
	@IsIn([...COURSE_MODERATION_ACTIONS])
	public action!: CourseModerationAction;
}
