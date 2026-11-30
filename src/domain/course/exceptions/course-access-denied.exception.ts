import { ForbiddenDomainError } from '@domain/shared/domain-exception';

export class CourseAccessDeniedException extends ForbiddenDomainError {
	// Раньше сюда передавали произвольный текст вместо слага → «Доступ к курсу "Course purchase required" запрещён»
	public constructor(courseSlug: string) {
		super(`Для доступа к материалам курса "${courseSlug}" требуется его приобрести.`);
	}
}
