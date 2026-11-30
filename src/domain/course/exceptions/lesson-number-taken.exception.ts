import { ConflictDomainError } from '@domain/shared/domain-exception';

// Номер урока сквозной и определяет его модуль и статьи: два «урока 28» в курсе недопустимы
export class LessonNumberTakenException extends ConflictDomainError {
	public constructor(sequenceOrder: number) {
		super(
			`Урок с номером ${sequenceOrder} уже есть в курсе. ` +
				'Номер урока сквозной: по нему определяются модуль и статьи урока.',
		);
	}
}
