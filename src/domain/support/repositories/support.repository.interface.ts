import type {
	NewSupportTicket,
	SupportStatus,
	SupportTicketEntity,
	SupportTicketRecord,
} from '../entities/support.entity';

// Токен — в @domain/shared/repository-tokens
export interface ISupportRepository {
	create(data: NewSupportTicket): Promise<SupportTicketEntity>;
	findById(id: string): Promise<SupportTicketRecord | null>;
	/** Обращения пользователя, новые сверху */
	listByUser(userId: string, take: number): Promise<SupportTicketEntity[]>;
	/** Обращения для админки: в статусе (null — все), новые сверху */
	listForAdmin(status: SupportStatus | null, take: number): Promise<SupportTicketRecord[]>;
	countByStatus(): Promise<Record<SupportStatus, number>>;
	countOpenByUser(userId: string): Promise<number>;
	saveReply(id: string, reply: string, repliedAt: Date): Promise<void>;
	setStatus(id: string, status: SupportStatus): Promise<void>;
}
