import { campaignEmail, confirmationEmail, plainTextToHtml } from './newsletter-emails';
import {
	generateConfirmToken,
	hashConfirmToken,
	isConfirmTokenShape,
	isValidUnsubscribeToken,
	newsletterLinks,
	normalizeEmail,
	normalizeLocale,
	unsubscribeToken,
} from './newsletter-policy';

describe('newsletter-policy', () => {
	it('email: trim и нижний регистр, мусор — null', () => {
		expect(normalizeEmail('  Ivan.Petrov@Mail.RU ')).toBe('ivan.petrov@mail.ru');
		expect(normalizeEmail('ivan@localhost')).toBeNull();
		expect(normalizeEmail('ivan petrov@mail.ru')).toBeNull();
		expect(normalizeEmail('<script>@x.ru')).toBeNull();
		expect(normalizeEmail(`${'a'.repeat(250)}@x.ru`)).toBeNull();
	});

	it('язык: en-US → en, неизвестный → ru', () => {
		expect(normalizeLocale('en-US')).toBe('en');
		expect(normalizeLocale('zh')).toBe('zh');
		expect(normalizeLocale('de')).toBe('ru');
		expect(normalizeLocale(null)).toBe('ru');
	});

	it('токен подтверждения: 43 символа base64url, в БД — sha256', () => {
		const token = generateConfirmToken(() => Buffer.alloc(32, 7));
		expect(isConfirmTokenShape(token)).toBe(true);
		expect(hashConfirmToken(token)).toMatch(/^[0-9a-f]{64}$/);
		expect(isConfirmTokenShape('short')).toBe(false);
	});

	it('ссылка отписки подписана: чужой id или другой секрет не подходят', () => {
		const token = unsubscribeToken('secret', 'sub-1');
		expect(isValidUnsubscribeToken('secret', 'sub-1', token)).toBe(true);
		expect(isValidUnsubscribeToken('secret', 'sub-2', token)).toBe(false);
		expect(isValidUnsubscribeToken('other', 'sub-1', token)).toBe(false);
		expect(isValidUnsubscribeToken('secret', 'sub-1', 'x')).toBe(false);
	});

	it('ссылки — от адреса сайта, one-click — через /api', () => {
		expect(newsletterLinks.confirm('https://ngalg.dev/', 'abc')).toBe(
			'https://ngalg.dev/newsletter/confirm?token=abc',
		);
		expect(newsletterLinks.oneClick('https://ngalg.dev', 'id 1', 't')).toBe(
			'https://ngalg.dev/api/newsletter/unsubscribe/one-click?id=id%201&token=t',
		);
	});
});

describe('newsletter-emails', () => {
	it('текст выпуска → HTML: экранирование, абзацы, ссылки', () => {
		expect(
			plainTextToHtml('Привет <b>все</b>!\nСтрока 2\n\nhttps://ngalg.dev/courses.'),
		).toBe(
			'<p style="margin:0 0 16px">Привет &lt;b&gt;все&lt;/b&gt;!<br>Строка 2</p>' +
				'<p style="margin:0 0 16px"><a href="https://ngalg.dev/courses" style="color:#4f46e5">https://ngalg.dev/courses</a>.</p>',
		);
	});

	it('письмо подтверждения: на языке подписчика, со ссылкой в тексте и HTML', () => {
		const email = confirmationEmail(
			'a@b.ru',
			'en',
			'https://ngalg.dev/newsletter/confirm?token=t&x=1',
		);
		expect(email.subject).toBe('Confirm your ngalg newsletter subscription');
		expect(email.text).toContain('https://ngalg.dev/newsletter/confirm?token=t&x=1');
		expect(email.html).toContain(
			'href="https://ngalg.dev/newsletter/confirm?token=t&amp;x=1"',
		);
	});

	it('выпуск: заголовки отписки в один клик; у теста — без них и с пометкой', () => {
		const draft = { subject: 'Новый модуль', body: 'Текст' };
		const real = campaignEmail('a@b.ru', 'ru', draft, {
			unsubscribeUrl: 'https://ngalg.dev/newsletter/unsubscribe?id=1&token=t',
			oneClickUrl: 'https://ngalg.dev/api/newsletter/unsubscribe/one-click?id=1&token=t',
		});
		expect(real.headers).toEqual({
			'List-Unsubscribe':
				'<https://ngalg.dev/api/newsletter/unsubscribe/one-click?id=1&token=t>',
			'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
		});
		expect(real.text).toContain(
			'Отписаться: https://ngalg.dev/newsletter/unsubscribe?id=1&token=t',
		);

		const test = campaignEmail(
			'admin@b.ru',
			'ru',
			draft,
			{ unsubscribeUrl: 'https://ngalg.dev/newsletter/unsubscribe', oneClickUrl: null },
			true,
		);
		expect(test.subject).toBe('[TEST] Новый модуль');
		expect(test.headers).toBe(undefined);
		expect(test.html).toContain('Тестовое письмо');
	});
});
