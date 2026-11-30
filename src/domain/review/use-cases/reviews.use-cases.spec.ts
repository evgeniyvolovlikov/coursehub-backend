import { InMemoryReviewRepository } from '../__fixtures__/in-memory-review.repository';
import type { ReviewActor } from '../entities/review.entity';
import { ReviewActionForbiddenException } from '../exceptions/review.exceptions';
import {
	DeleteMyReviewUseCase,
	GetCourseReviewSummaryUseCase,
	ListCourseReviewsUseCase,
	ModerateReviewUseCase,
	SaveMyReviewUseCase,
} from './reviews.use-cases';

const COURSE = 'modern-angular';
const STUDENT: ReviewActor = { id: 'student', role: 'USER' };
const OTHER: ReviewActor = { id: 'other', role: 'USER' };
const ADMIN: ReviewActor = { id: 'admin', role: 'ADMIN' };

describe('отзывы с премодерацией', () => {
	let repository: InMemoryReviewRepository;
	let save: SaveMyReviewUseCase;
	let list: ListCourseReviewsUseCase;
	let summary: GetCourseReviewSummaryUseCase;
	let moderate: ModerateReviewUseCase;
	let remove: DeleteMyReviewUseCase;

	beforeEach(() => {
		repository = new InMemoryReviewRepository()
			.addCourse(COURSE)
			.addAuthor(STUDENT.id)
			.addAuthor(OTHER.id)
			.setProgress(COURSE, STUDENT.id, 10)
			.setProgress(COURSE, OTHER.id, 10);
		save = new SaveMyReviewUseCase(repository);
		list = new ListCourseReviewsUseCase(repository);
		summary = new GetCourseReviewSummaryUseCase(repository);
		moderate = new ModerateReviewUseCase(repository);
		remove = new DeleteMyReviewUseCase(repository);
	});

	const reviewId = async (actor: ReviewActor = STUDENT): Promise<string> => {
		const state = await save.execute(COURSE, actor, { rating: 5, body: 'Отличный курс' });
		if (!state.review) throw new Error('отзыв не сохранён');
		return state.review.id;
	};

	it('новый отзыв ждёт модерации и не виден публично', async () => {
		const state = await save.execute(COURSE, STUDENT, { rating: 5, body: 'Отличный курс' });

		expect(state.review?.status).toBe('PENDING');
		expect((await list.execute(COURSE, null)).items).toEqual([]);
		expect((await list.execute(COURSE, OTHER)).items).toEqual([]);
		expect((await summary.execute(COURSE, null)).count).toBe(0);
	});

	it('автор видит свой отзыв на модерации через me', async () => {
		await reviewId();
		const { me } = await summary.execute(COURSE, STUDENT);
		expect(me?.review?.status).toBe('PENDING');
	});

	it('админ видит очередь модерации и одобряет отзыв', async () => {
		const id = await reviewId();
		await reviewId(OTHER);

		const queue = await list.execute(COURSE, ADMIN, { status: 'PENDING' });
		expect(queue.items).toHaveLength(2);
		expect(queue.items[0]?.permissions).toMatchObject({ canHide: true, canRestore: true });

		const approved = await moderate.execute(id, ADMIN, false);
		expect(approved.status).toBe('PUBLISHED');
		expect((await list.execute(COURSE, null)).items.map((r) => r.id)).toEqual([id]);
		expect((await summary.execute(COURSE, null)).count).toBe(1);
		expect((await list.execute(COURSE, ADMIN, { status: 'PENDING' })).items).toHaveLength(
			1,
		);
	});

	it('админ отклоняет отзыв: он не публикуется', async () => {
		const id = await reviewId();
		const rejected = await moderate.execute(id, ADMIN, true);

		expect(rejected.status).toBe('HIDDEN');
		expect((await list.execute(COURSE, null)).items).toEqual([]);
	});

	it('правка опубликованного отзыва снова отправляет его на модерацию', async () => {
		const id = await reviewId();
		await moderate.execute(id, ADMIN, false);

		const state = await save.execute(COURSE, STUDENT, { rating: 4, body: 'Хороший курс' });

		expect(state.review?.status).toBe('PENDING');
		expect((await list.execute(COURSE, null)).items).toEqual([]);
	});

	it('сохранение без изменений не сбрасывает публикацию', async () => {
		const id = await reviewId();
		await moderate.execute(id, ADMIN, false);

		const state = await save.execute(COURSE, STUDENT, { rating: 5, body: 'Отличный курс' });

		expect(state.review?.status).toBe('PUBLISHED');
	});

	it('повторное одобрение опубликованного отзыва запрещено', async () => {
		const id = await reviewId();
		await moderate.execute(id, ADMIN, false);

		await expect(moderate.execute(id, ADMIN, false)).rejects.toBeInstanceOf(
			ReviewActionForbiddenException,
		);
	});

	it('модерировать может только админ', async () => {
		const id = await reviewId();
		await moderate.execute(id, ADMIN, false);

		await expect(moderate.execute(id, OTHER, true)).rejects.toBeInstanceOf(
			ReviewActionForbiddenException,
		);
	});

	it('автор может удалить отзыв в любом статусе, в том числе отклонённый', async () => {
		const id = await reviewId();
		await moderate.execute(id, ADMIN, true);

		const state = await remove.execute(COURSE, STUDENT);

		expect(state.review).toBeNull();
		expect(repository.reviews.size).toBe(0);
	});

	it('фильтр по статусу не действует для не-админа', async () => {
		const id = await reviewId();
		await moderate.execute(id, ADMIN, true);

		expect((await list.execute(COURSE, OTHER, { status: 'HIDDEN' })).items).toEqual([]);
	});
});
