import type {
	NewSupportTicket,
	SupportAuthor,
	SupportStatus,
	SupportTicketEntity,
	SupportTicketRecord,
} from '../entities/support.entity';
import type { ISupportRepository } from '../repositories/support.repository.interface';

const byNewest = (a: SupportTicketEntity, b: SupportTicketEntity): number =>
	b.createdAt.getTime() - a.createdAt.getTime();

export class InMemorySupportRepository implements ISupportRepository {
	public readonly tickets = new Map<string, SupportTicketEntity>();
	public readonly authors = new Map<string, SupportAuthor>();
	private seq = 0;

	public constructor(private readonly now: () => Date = () => new Date()) {}

	public async create(data: NewSupportTicket): Promise<SupportTicketEntity> {
		this.seq += 1;
		const createdAt = new Date(this.now().getTime() + this.seq);
		const ticket: SupportTicketEntity = {
			id: `0000000${this.seq}-aaaa-4bbb-8ccc-000000000000`.slice(-36),
			...data,
			status: 'OPEN',
			reply: null,
			repliedAt: null,
			createdAt,
			updatedAt: createdAt,
		};
		this.tickets.set(ticket.id, ticket);
		return ticket;
	}

	public async findById(id: string): Promise<SupportTicketRecord | null> {
		const ticket = this.tickets.get(id);
		return ticket ? this.toRecord(ticket) : null;
	}

	public async listByUser(userId: string, take: number): Promise<SupportTicketEntity[]> {
		return [...this.tickets.values()]
			.filter((t) => t.userId === userId)
			.sort(byNewest)
			.slice(0, take);
	}

	public async listForAdmin(
		status: SupportStatus | null,
		take: number,
	): Promise<SupportTicketRecord[]> {
		return [...this.tickets.values()]
			.filter((t) => status === null || t.status === status)
			.sort(byNewest)
			.slice(0, take)
			.map((t) => this.toRecord(t));
	}

	public async countByStatus(): Promise<Record<SupportStatus, number>> {
		const counts: Record<SupportStatus, number> = { OPEN: 0, ANSWERED: 0, CLOSED: 0 };
		for (const t of this.tickets.values()) counts[t.status] += 1;
		return counts;
	}

	public async countOpenByUser(userId: string): Promise<number> {
		return [...this.tickets.values()].filter(
			(t) => t.userId === userId && t.status === 'OPEN',
		).length;
	}

	public async saveReply(id: string, reply: string, repliedAt: Date): Promise<void> {
		const ticket = this.tickets.get(id);
		if (!ticket) return;
		this.tickets.set(id, {
			...ticket,
			reply,
			repliedAt,
			status: 'ANSWERED',
			updatedAt: repliedAt,
		});
	}

	public async setStatus(id: string, status: SupportStatus): Promise<void> {
		const ticket = this.tickets.get(id);
		if (ticket) this.tickets.set(id, { ...ticket, status });
	}

	private toRecord(ticket: SupportTicketEntity): SupportTicketRecord {
		const author = this.authors.get(ticket.userId) ?? {
			email: `${ticket.userId}@example.com`,
			username: ticket.userId,
		};
		return { ticket, author };
	}
}
