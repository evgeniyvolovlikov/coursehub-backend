export interface SyllabusCourse {
	/** Слаг по умолчанию; seed позволяет переопределить его через SEED_COURSE_SLUG */
	slug: string;
	title: string;
	description: string;
}

export const SYLLABUS_COURSE: SyllabusCourse = {
	slug: 'regression-course',
	title: 'Регрессионный курс',
	description:
		'Синтетический курс для проверки учебной программы, связей статей и агрегации.',
};
