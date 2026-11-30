import type { IEmailSender, OutgoingEmail } from '@domain/shared/email-sender.port';
import type { DomainLogger } from '@domain/shared/logger.port';

import { InMemorySupportRepository } from '../__fixtures__/in-memory-support.repository';
import type { SupportActor, SupportSettings } from '../entities/support.entity';
import {
	SupportForbiddenException,
	SupportTicketClosedException,
	SupportTicketInvalidException,
	SupportTooManyOpenTicketsException,
} from '../exceptions/support.exceptions';
import {
	CloseSupportTicketUseCase,
	CreateSupportTicketUseCase,
	ListMySupportTicketsUseCase,
	ListSupportTicketsUseCase,
	ReplyToSupportTicketUseCase,
} from './support.use-cases';

class FakeSender implements IEmailSender {
	public readonly sent: OutgoingEmail[] = [];
	public fail = false;

	public async send(email: OutgoingEmail): Promise<void> {
		if (this.fail) throw new Error('smtp down');
		this.sent.push(email);
	}
}

const silentLogger: DomainLogger = { log: () => undefined, warn: () => undefined };
const settings: SupportSettings = {
	supportEmail: 'help@ngalg.dev',
	siteUrl: 'https://ngalg.dev/',
};
const student: SupportActor = { id: 'user-1', role: 'USER' };
const admin: SupportActor = { id: 'admin-1', role: 'ADMIN' };
const draft = {
	category: 'BUG',
	subject: '  Видео   не грузится ',
	body: 'Урок 28 не открывается\n\n\n\nв Safari',
	locale: 'en',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function setup(overrides: Partial<SupportSettings> = {}): any {
	const repository = new InMemorySupportRepository(() => new Date('2026-10-27T10:00:00Z'));
	repository.authors.set('user-1', { email: 'ivan@mail.ru', username: 'ivan' });
	const sender = new FakeSender();
	const config = { ...settings, ...overrides };
	return {
		repository,
		sender,
		create: new CreateSupportTicketUseCase(repository, sender, config, silentLogger),
		listMine: new ListMySupportTicketsUseCase(repository),
		list: new ListSupportTicketsUseCase(repository),
		reply: new ReplyToSupportTicketUseCase(repository, sender, config, silentLogger),
		close: new CloseSupportTicketUseCase(repository),
	};
}

describe('support use-cases', () => {
	it('обращение нормализуется, сохраняется и уходит письмом в поддержку с Reply-To', async () => {
		const { create, sender } = setup();
		const view = await create.execute(student, draft);

		expect(view.subject).toBe('Видео не грузится');
		expect(view.body).toBe('Урок 28 не открывается\n\nв Safari');
		expect(view.status).toBe('OPEN');
		expect(view.number).toHaveLength(8);
		expect(sender.sent).toHaveLength(1);
		expect(sender.sent[0]?.to).toBe('help@ngalg.dev');
		expect(sender.sent[0]?.headers?.['Reply-To']).toBe('ivan@mail.ru');
		expect(sender.sent[0]?.html).toContain('https://ngalg.dev/account/support-inbox');
	});

	it('HTML в тексте обращения экранируется в письме', async () => {
		const { create, sender } = setup();
		await create.execute(student, { ...draft, body: '<script>alert(1)</script> помогите' });
		expect(sender.sent[0]?.html).not.toContain('<script>');
		expect(sender.sent[0]?.html).toContain('&lt;script&gt;');
	});

	it('без SUPPORT_EMAIL и при сбое SMTP обращение всё равно сохраняется', async () => {
		const noEmail = setup({ supportEmail: null });
		await noEmail.create.execute(student, draft);
		expect(noEmail.sender.sent).toHaveLength(0);
		expect(noEmail.repository.tickets.size).toBe(1);

		const broken = setup();
		broken.sender.fail = true;
		await expect(broken.create.execute(student, draft)).resolves.toBeDefined();
		expect(broken.repository.tickets.size).toBe(1);
	});

	it('валидация: категория, короткие тема и текст', async () => {
		const { create } = setup();
		await expect(
			create.execute(student, { category: 'SPAM', subject: 'a', body: 'коротко' }),
		).rejects.toBeInstanceOf(SupportTicketInvalidException);
	});

	it('не больше трёх обращений без ответа', async () => {
		const { create } = setup();
		for (let i = 0; i < 3; i += 1) await create.execute(student, draft);
		await expect(create.execute(student, draft)).rejects.toBeInstanceOf(
			SupportTooManyOpenTicketsException,
		);
	});

	it('ответ: статус ANSWERED, письмо пользователю на его языке, виден в профиле', async () => {
		const { create, reply, listMine, sender } = setup({ supportEmail: null });
		const ticket = await create.execute(student, draft);

		const result = await reply.execute(admin, ticket.id, 'Обновите браузер.');
		expect(result.emailSent).toBe(true);
		expect(result.ticket.status).toBe('ANSWERED');
		expect(sender.sent[0]?.to).toBe('ivan@mail.ru');
		expect(sender.sent[0]?.subject).toContain('ngalg support reply');
		expect(sender.sent[0]?.text).toContain('https://ngalg.dev/account/support');

		const [mine] = await listMine.execute(student);
		expect(mine?.reply).toBe('Обновите браузер.');
		expect(mine?.repliedAt).toBeInstanceOf(Date);
	});

	it('автор без почты (сайт её не хранит): ответ только на сайте, письмо не отправляется', async () => {
		const { create, reply, sender, repository } = setup({ supportEmail: null });
		repository.authors.set('user-1', { email: null, username: 'ivan' });
		const ticket = await create.execute(student, draft);

		const result = await reply.execute(admin, ticket.id, 'Ответ');
		expect(result.emailSent).toBe(false);
		expect(sender.sent).toEqual([]);
		expect(repository.tickets.get(ticket.id)?.reply).toBe('Ответ');
	});

	it('ответ сохраняется, даже если письмо не ушло', async () => {
		const { create, reply, sender, repository } = setup({ supportEmail: null });
		const ticket = await create.execute(student, draft);
		sender.fail = true;
		const result = await reply.execute(admin, ticket.id, 'Ответ');
		expect(result.emailSent).toBe(false);
		expect(repository.tickets.get(ticket.id)?.reply).toBe('Ответ');
	});

	it('закрытое обращение: ответить нельзя, повторное закрытие — не ошибка', async () => {
		const { create, reply, close } = setup();
		const ticket = await create.execute(student, draft);
		await close.execute(admin, ticket.id);
		await expect(close.execute(admin, ticket.id)).resolves.toMatchObject({
			status: 'CLOSED',
		});
		await expect(reply.execute(admin, ticket.id, 'Ответ')).rejects.toBeInstanceOf(
			SupportTicketClosedException,
		);
	});

	it('очередь и ответы — только админу; счётчики по статусам', async () => {
		const { create, list, reply } = setup();
		await create.execute(student, draft);
		await expect(list.execute(student, null)).rejects.toBeInstanceOf(
			SupportForbiddenException,
		);
		await expect(reply.execute(student, 'x', 'y')).rejects.toBeInstanceOf(
			SupportForbiddenException,
		);
		const page = await list.execute(admin, 'OPEN');
		expect(page.items).toHaveLength(1);
		expect(page.items[0]?.author.email).toBe('ivan@mail.ru');
		expect(page.counts).toEqual({ OPEN: 1, ANSWERED: 0, CLOSED: 0 });
	});
});
