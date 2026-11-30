import {
	CATEGORY_ID,
	InMemoryArticleRepository,
	articleInput,
} from '../__fixtures__/in-memory-article.repository';
import { AccessDeniedException } from '../exceptions/access-denied.exception';
import { ArticleAlreadyExistsException } from '../exceptions/article-already-exists.exception';
import { ArticleCodeAlreadyExistsException } from '../exceptions/article-code-already-exists.exception';
import { ArticleNotFoundException } from '../exceptions/article-not-found.exception';
import { CategoryAlreadyExistsException } from '../exceptions/category-already-exists.exception';
import { CategoryNotEmptyException } from '../exceptions/category-not-empty.exception';
import { CategoryNotFoundException } from '../exceptions/category-not-found.exception';
import { InvalidArticleCodeException } from '../exceptions/invalid-article-code.exception';
import { SectionAlreadyExistsException } from '../exceptions/section-already-exists.exception';
import { SectionNotEmptyException } from '../exceptions/section-not-empty.exception';
import { SectionNotFoundException } from '../exceptions/section-not-found.exception';
import { sanitizeArticlePayload } from '../utils/article-sanitizer.util';
import { CreateArticleUseCase } from './create-article.use-case';
import { CreateCategoryUseCase } from './create-category.use-case';
import { CreateSectionUseCase } from './create-section.use-case';
import { DeleteArticleUseCase } from './delete-article.use-case';
import { DeleteCategoryUseCase } from './delete-category.use-case';
import { DeleteSectionUseCase } from './delete-section.use-case';
import { GetArticleByIdUseCase } from './get-article-by-id.use-case';
import { GetArticlesUseCase } from './get-articles.use-case';
import { GetNavigationTreeUseCase } from './get-navigation-tree.use-case';
import { UpdateArticleUseCase } from './update-article.use-case';
import { UpdateCategoryUseCase } from './update-category.use-case';
import { UpdateSectionUseCase } from './update-section.use-case';

// Санитайзер тянет jsdom (ESM); здесь проверяется, что use case его вызывает для нужных полей
jest.mock('@shared/utils/html-sanitizer.util', () => ({
	sanitizeHtml: (html: string): string => html.replace(/<script>.*?<\/script>/g, ''),
}));

const AUTHOR = 'admin';
const XSS = '<script>alert(1)</script>';

const glossary = (kindNumber: number): { kind: 'GLOSSARY'; kindNumber: number } => ({
	kind: 'GLOSSARY',
	kindNumber,
});

describe('CreateArticleUseCase', () => {
	it('создаёт статью с кодом Гл-08 и чистит HTML', async () => {
		const repo = new InMemoryArticleRepository();
		const article = await new CreateArticleUseCase(repo).execute(
			articleInput({ ...glossary(8), leadText: `Лид${XSS}` }),
		);
		expect(article.code).toBe('Гл-08');
		expect(article.leadText).toBe('Лид');
	});

	it('слаг занят, код занят, нет категории → ошибки', async () => {
		const repo = new InMemoryArticleRepository();
		repo.seed(articleInput({ ...glossary(8) }));
		const create = new CreateArticleUseCase(repo);

		await expect(create.execute(articleInput())).rejects.toBeInstanceOf(
			ArticleAlreadyExistsException,
		);
		await expect(
			create.execute(articleInput({ slug: 'other', ...glossary(8) })),
		).rejects.toBeInstanceOf(ArticleCodeAlreadyExistsException);
		await expect(
			create.execute(articleInput({ slug: 'other', categoryId: 'nope' })),
		).rejects.toBeInstanceOf(CategoryNotFoundException);
	});

	it.each([
		[{ kind: 'GLOSSARY' as const, kindNumber: null }],
		[{ kind: null, kindNumber: 8 }],
		[glossary(0)],
		[glossary(100)],
	])('код задаётся парой и с номером 1..99: %p → 400', async (code) => {
		await expect(
			new CreateArticleUseCase(new InMemoryArticleRepository()).execute(
				articleInput(code),
			),
		).rejects.toBeInstanceOf(InvalidArticleCodeException);
	});
});

describe('UpdateArticleUseCase', () => {
	function setup(): { repo: InMemoryArticleRepository; id: string } {
		const repo = new InMemoryArticleRepository();
		const { id } = repo.seed(articleInput({ ...glossary(8) }));
		repo.seed(articleInput({ slug: 'taken', ...glossary(9) }));
		return { repo, id };
	}

	it('меняется только номер кода: Гл-08 → Гл-10', async () => {
		const { repo, id } = setup();
		const article = await new UpdateArticleUseCase(repo).execute(
			id,
			{ kindNumber: 10 },
			AUTHOR,
			'USER',
		);
		expect(article.code).toBe('Гл-10');
	});

	it('код можно убрать парой null, свой же код не конфликт', async () => {
		const { repo, id } = setup();
		const update = new UpdateArticleUseCase(repo);
		await expect(update.execute(id, glossary(8), AUTHOR, 'USER')).resolves.toMatchObject({
			code: 'Гл-08',
		});
		await expect(
			update.execute(id, { kind: null, kindNumber: null }, AUTHOR, 'USER'),
		).resolves.toMatchObject({ code: null });
	});

	it('чужой код, занятый слаг, нет категории → ошибки', async () => {
		const { repo, id } = setup();
		const update = new UpdateArticleUseCase(repo);
		await expect(
			update.execute(id, { kindNumber: 9 }, AUTHOR, 'USER'),
		).rejects.toBeInstanceOf(ArticleCodeAlreadyExistsException);
		await expect(
			update.execute(id, { slug: 'taken' }, AUTHOR, 'USER'),
		).rejects.toBeInstanceOf(ArticleAlreadyExistsException);
		await expect(
			update.execute(id, { categoryId: 'nope' }, AUTHOR, 'USER'),
		).rejects.toBeInstanceOf(CategoryNotFoundException);
	});

	it('править может автор или админ', async () => {
		const { repo, id } = setup();
		const update = new UpdateArticleUseCase(repo);
		await expect(
			update.execute(id, { title: 'x' }, 'stranger', 'USER'),
		).rejects.toBeInstanceOf(AccessDeniedException);
		await expect(
			update.execute(id, { title: 'Новое' }, 'stranger', 'ADMIN'),
		).resolves.toMatchObject({ title: 'Новое' });
		await expect(update.execute('nope', {}, AUTHOR, 'ADMIN')).rejects.toBeInstanceOf(
			ArticleNotFoundException,
		);
	});
});

describe('чтение и удаление статьи', () => {
	it('черновик видят автор и админ, остальным — 404', async () => {
		const repo = new InMemoryArticleRepository();
		const { id } = repo.seed(articleInput({ status: 'DRAFT' }));
		const get = new GetArticleByIdUseCase(repo);

		await expect(get.execute(id)).rejects.toBeInstanceOf(ArticleNotFoundException);
		await expect(get.execute(id, 'stranger', 'USER')).rejects.toBeInstanceOf(
			ArticleNotFoundException,
		);
		await expect(get.execute(id, AUTHOR, 'USER')).resolves.toBeDefined();
		await expect(get.execute(id, 'stranger', 'ADMIN')).resolves.toBeDefined();
		await expect(get.execute('nope')).rejects.toBeInstanceOf(ArticleNotFoundException);
	});

	it('список: не-админ видит только опубликованное, какой бы статус ни просил', async () => {
		const repo = new InMemoryArticleRepository();
		repo.seed(articleInput({ slug: 'a' }));
		repo.seed(articleInput({ slug: 'b', status: 'DRAFT' }));
		const list = new GetArticlesUseCase(repo);
		const filters = { status: 'DRAFT' as const, limit: 10, offset: 0 };

		await expect(list.execute(filters, 'USER')).resolves.toMatchObject({ total: 1 });
		const admin = await list.execute(filters, 'ADMIN');
		expect(admin.items.map((item) => item.slug)).toEqual(['b']);
	});

	it('удалить может автор или админ', async () => {
		const repo = new InMemoryArticleRepository();
		const { id } = repo.seed(articleInput());
		const remove = new DeleteArticleUseCase(repo);

		await expect(remove.execute(id, 'stranger', 'USER')).rejects.toBeInstanceOf(
			AccessDeniedException,
		);
		await remove.execute(id, AUTHOR, 'USER');
		expect(repo.articles.has(id)).toBe(false);
		await expect(remove.execute(id, AUTHOR, 'ADMIN')).rejects.toBeInstanceOf(
			ArticleNotFoundException,
		);
	});
});

describe('разделы и категории справочника', () => {
	it('раздел: создание, дубль названия, переименование', async () => {
		const repo = new InMemoryArticleRepository();
		const create = new CreateSectionUseCase(repo);
		const section = await create.execute({ title: 'Angular' });
		await create.execute({ title: 'RxJS', orderIndex: 2 });

		expect(section.orderIndex).toBe(0);
		await expect(create.execute({ title: 'Angular' })).rejects.toBeInstanceOf(
			SectionAlreadyExistsException,
		);

		const update = new UpdateSectionUseCase(repo);
		await expect(update.execute(section.id, { title: 'RxJS' })).rejects.toBeInstanceOf(
			SectionAlreadyExistsException,
		);
		await expect(
			update.execute(section.id, { title: 'Angular 22' }),
		).resolves.toMatchObject({ title: 'Angular 22' });
		await expect(update.execute('nope', {})).rejects.toBeInstanceOf(
			SectionNotFoundException,
		);
	});

	it('раздел со статьями не удаляется, пустой — вместе с категориями', async () => {
		const repo = new InMemoryArticleRepository();
		const remove = new DeleteSectionUseCase(repo);
		repo.sections.set('angular', {
			id: 'angular',
			title: 'Angular',
			orderIndex: 0,
			createdAt: new Date(),
			updatedAt: new Date(),
		});
		const { id } = repo.seed(articleInput());

		await expect(remove.execute('angular')).rejects.toBeInstanceOf(
			SectionNotEmptyException,
		);
		repo.articles.delete(id);
		await remove.execute('angular');
		expect(repo.categories.has(CATEGORY_ID)).toBe(false);
		await expect(remove.execute('angular')).rejects.toBeInstanceOf(
			SectionNotFoundException,
		);
	});

	it('категория: нет раздела, дубль в разделе, создание', async () => {
		const repo = new InMemoryArticleRepository();
		const { id: sectionId } = await new CreateSectionUseCase(repo).execute({ title: 'A' });
		const create = new CreateCategoryUseCase(repo);

		await expect(create.execute({ title: 'x', sectionId: 'nope' })).rejects.toBeInstanceOf(
			SectionNotFoundException,
		);
		const category = await create.execute({ title: 'Signals', sectionId });
		expect(category.orderIndex).toBe(0);
		await expect(create.execute({ title: 'Signals', sectionId })).rejects.toBeInstanceOf(
			CategoryAlreadyExistsException,
		);
	});

	it('категория: перенос в другой раздел и конфликт названий', async () => {
		const repo = new InMemoryArticleRepository();
		const sections = new CreateSectionUseCase(repo);
		const first = await sections.execute({ title: 'A' });
		const second = await sections.execute({ title: 'B' });
		const categories = new CreateCategoryUseCase(repo);
		const moved = await categories.execute({ title: 'Signals', sectionId: first.id });
		await categories.execute({ title: 'Forms', sectionId: second.id });
		const update = new UpdateCategoryUseCase(repo);

		await expect(update.execute(moved.id, { sectionId: 'nope' })).rejects.toBeInstanceOf(
			SectionNotFoundException,
		);
		await expect(
			update.execute(moved.id, { title: 'Forms', sectionId: second.id }),
		).rejects.toBeInstanceOf(CategoryAlreadyExistsException);
		await expect(update.execute(moved.id, { sectionId: second.id })).resolves.toMatchObject(
			{ sectionId: second.id },
		);
		await expect(update.execute(moved.id, { orderIndex: 3 })).resolves.toMatchObject({
			orderIndex: 3,
		});
		await expect(update.execute('nope', {})).rejects.toBeInstanceOf(
			CategoryNotFoundException,
		);
	});

	it('категория со статьями не удаляется', async () => {
		const repo = new InMemoryArticleRepository();
		const remove = new DeleteCategoryUseCase(repo);
		const { id } = repo.seed(articleInput());

		await expect(remove.execute(CATEGORY_ID)).rejects.toBeInstanceOf(
			CategoryNotEmptyException,
		);
		repo.articles.delete(id);
		await remove.execute(CATEGORY_ID);
		await expect(remove.execute(CATEGORY_ID)).rejects.toBeInstanceOf(
			CategoryNotFoundException,
		);
	});

	it('дерево навигации отдаётся из репозитория', async () => {
		const repo = new InMemoryArticleRepository();
		const tree = [{ id: 's', title: 'Angular', items: [] }];
		jest.spyOn(repo, 'findNavigationTree').mockResolvedValue(tree);
		await expect(new GetNavigationTreeUseCase(repo).execute()).resolves.toBe(tree);
	});
});

describe('sanitizeArticlePayload', () => {
	it('чистит HTML в лиде, описании и блоках, код и картинки не трогает', () => {
		const result = sanitizeArticlePayload({
			description: `Описание${XSS}`,
			blocks: [
				{ type: 'TEXT', data: { format: 'HTML', content: `<p>a</p>${XSS}` } },
				{ type: 'TEXT', data: { format: 'MARKDOWN', content: XSS } },
				{ type: 'NOTE', data: { text: `n${XSS}` } },
				{ type: 'COMPLEXITY', data: { description: `O(n)${XSS}` } },
				{
					type: 'FEATURES',
					data: { items: [{ title: 't', description: `d${XSS}` }, {}] },
				},
				{ type: 'FEATURES', data: {} },
				{ type: 'CODE', data: { code: XSS } },
				{ type: 'NOTE', data: {} },
				{ type: 'COMPLEXITY', data: {} },
			],
		});

		expect(result.description).toBe('Описание');
		expect(result.blocks?.map((block) => block.data)).toEqual([
			{ format: 'HTML', content: '<p>a</p>' },
			{ format: 'MARKDOWN', content: XSS },
			{ text: 'n' },
			{ description: 'O(n)' },
			{ items: [{ title: 't', description: 'd' }, { description: '' }] },
			{ items: [] },
			{ code: XSS },
			{},
			{},
		]);
	});
});
