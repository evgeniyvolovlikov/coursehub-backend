import type { SyllabusReconciliation } from '@domain/curriculum/utils/syllabus-reconciliation';

import type { SeedReport } from './syllabus-seeder';

const yesNo = (value: boolean, yes: string, no: string): string => (value ? yes : no);

/** Сводка обзорной таблицы: по строке на модуль, как в силлабусе */
export function formatCoverage(reconciliation: SyllabusReconciliation): string[] {
	const { coverage } = reconciliation;
	const rows = coverage.modules.map(
		(row) =>
			`  ${row.module.number} · ${row.module.title}: уроки ${row.module.lessonFrom}–` +
			`${row.module.lessonTo}, создано ${row.lessonsCreated}/${row.lessonsTotal}, ` +
			`со статьями ${row.lessonsWithArticles}, статей ${row.articlesCount}`,
	);
	const { totals } = coverage;
	return [
		'Обзорная таблица:',
		...rows,
		`  Итого: уроков ${totals.lessons}, со статьями ${totals.lessonsWithArticles}, ` +
			`статей ${totals.articles} (по модулям ${totals.articlesAcrossModules})`,
	];
}

export function formatReconciliation(reconciliation: SyllabusReconciliation): string[] {
	const { problems } = reconciliation;
	return problems.length === 0
		? ['Сверка с силлабусом и планом статей: расхождений нет.']
		: [
				`Сверка с силлабусом и планом статей: расхождений ${problems.length}.`,
				...problems.map((problem) => `  • ${problem}`),
			];
}

export function formatSeedReport(report: SeedReport): string[] {
	const { admin, course, modules, lessons, navigation, articles, skipped } = report;
	return [
		admin.created
			? 'Администратор создан: войдите через Яндекс ID под логином из ADMIN_YANDEX_LOGIN — ' +
				'вход привяжется к нему'
			: 'Администратор уже есть: материалы seed’а записаны от его имени',
		`Курс «${course.slug}»: ${yesNo(course.created, 'создан (не опубликован)', 'уже был')}`,
		`Модули: создано ${modules.created}, уже были ${modules.existing}; диапазоны ` +
			`${yesNo(modules.rangesChanged, 'назначены по силлабусу', 'без изменений')}, ` +
			`модуль пересчитан у ${modules.lessonsReassigned} уроков`,
		`Уроки: создано ${lessons.created}, уже были ${lessons.existing}`,
		`Навигация: раздел ${yesNo(navigation.sectionCreated, 'создан', 'уже был')}, ` +
			`категорий создано ${navigation.categoriesCreated}`,
		`Статьи: создано черновиков ${articles.created.length}, уже были ${articles.existing}, ` +
			`уроки приведены к плану у ${articles.relinked.length}` +
			(articles.relinked.length > 0 && articles.relinked.length <= 10
				? ` (${articles.relinked.join(', ')})`
				: ''),
		...(report.content
			? [
					`Тексты: заполнено уроков ${report.content.lessonsFilled}, опубликовано ` +
						`статей ${report.content.articlesPublished.length} (правки из админки не ` +
						'перезаписываются, кроме уроков из --overwrite-lessons)',
				]
			: ['Тексты: файл content/course-content.json не найден, импорт пропущен']),
		...(skipped.length > 0
			? [`Пропущено статей: ${skipped.length}`, ...skipped.map((s) => `  • ${s}`)]
			: []),
		...formatCoverage(report.reconciliation),
		...formatReconciliation(report.reconciliation),
	];
}
