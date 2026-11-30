import { Injectable } from '@nestjs/common';

import { Prisma } from '@prisma/client';

import {
	type NewSupportTicket,
	SUPPORT_LOCALES,
	type SupportLocale,
	type SupportStatus,
	type SupportTicketEntity,
	type SupportTicketRecord,
} from '@domain/support/entities/support.entity';
import type { ISupportRepository } from '@domain/support/repositories/support.repository.interface';

import { PrismaService } from '../../database/prisma.service';

const TICKET_SELECT = {
	id: true,
	userId: true,
	category: true,
	subject: true,
	body: true,
	locale: true,
	status: true,
	reply: true,
	repliedAt: true,
	createdAt: true,
	updatedAt: true,
} as const satisfies Prisma.SupportTicketSelect;

const RECORD_SELECT = {
	...TICKET_SELECT,
	// username живёт в Profile, а не в User; профиля может не быть
	user: { select: { profile: { select: { username: true } } } },
} as const satisfies Prisma.SupportTicketSelect;

type TicketRow = Prisma.SupportTicketGetPayload<{ select: typeof TICKET_SELECT }>;
type RecordRow = Prisma.SupportTicketGetPayload<{ select: typeof RECORD_SELECT }>;

/** locale в БД ограничен CHECK-ом; приведение — страховка типа */
const toLocale = (raw: string): SupportLocale =>
	(SUPPORT_LOCALES as readonly string[]).includes(raw) ? (raw as SupportLocale) : 'ru';

const toEntity = (row: TicketRow): SupportTicketEntity => ({
	...row,
	locale: toLocale(row.locale),
});

const toRecord = ({ user, ...row }: RecordRow): SupportTicketRecord => ({
	ticket: toEntity(row),
	// Почту пользователей сайт не хранит
	author: { email: null, username: user.profile?.username ?? null },
});

@Injectable()
export class PrismaSupportRepository implements ISupportRepository {
	public constructor(private readonly prisma: PrismaService) {}

	public async create(data: NewSupportTicket): Promise<SupportTicketEntity> {
		const row = await this.prisma.supportTicket.create({ data, select: TICKET_SELECT });
		return toEntity(row);
	}

	public async findById(id: string): Promise<SupportTicketRecord | null> {
		const row = await this.prisma.supportTicket.findUnique({
			where: { id },
			select: RECORD_SELECT,
		});
		return row ? toRecord(row) : null;
	}

	public async listByUser(userId: string, take: number): Promise<SupportTicketEntity[]> {
		const rows = await this.prisma.supportTicket.findMany({
			where: { userId },
			orderBy: { createdAt: 'desc' },
			take,
			select: TICKET_SELECT,
		});
		return rows.map(toEntity);
	}

	public async listForAdmin(
		status: SupportStatus | null,
		take: number,
	): Promise<SupportTicketRecord[]> {
		const rows = await this.prisma.supportTicket.findMany({
			where: status ? { status } : {},
			orderBy: { createdAt: 'desc' },
			take,
			select: RECORD_SELECT,
		});
		return rows.map(toRecord);
	}

	public async countByStatus(): Promise<Record<SupportStatus, number>> {
		const groups = await this.prisma.supportTicket.groupBy({
			by: ['status'],
			_count: { _all: true },
		});
		const counts: Record<SupportStatus, number> = { OPEN: 0, ANSWERED: 0, CLOSED: 0 };
		for (const group of groups) counts[group.status] = group._count._all;
		return counts;
	}

	public async countOpenByUser(userId: string): Promise<number> {
		return this.prisma.supportTicket.count({ where: { userId, status: 'OPEN' } });
	}

	public async saveReply(id: string, reply: string, repliedAt: Date): Promise<void> {
		await this.prisma.supportTicket.update({
			where: { id },
			data: { reply, repliedAt, status: 'ANSWERED' },
			select: { id: true },
		});
	}

	public async setStatus(id: string, status: SupportStatus): Promise<void> {
		await this.prisma.supportTicket.update({
			where: { id },
			data: { status },
			select: { id: true },
		});
	}
}
