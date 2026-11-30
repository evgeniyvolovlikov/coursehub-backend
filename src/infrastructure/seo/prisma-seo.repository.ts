import { Injectable } from '@nestjs/common';

import type { PublishedCourse } from '@domain/seo/entities/seo.entity';
import type { ISeoRepository } from '@domain/seo/repositories/seo.repository.interface';

import { PrismaService } from '../database/prisma.service';

@Injectable()
export class PrismaSeoRepository implements ISeoRepository {
	public constructor(private readonly prisma: PrismaService) {}

	public async listPublishedCourses(): Promise<PublishedCourse[]> {
		return this.prisma.course.findMany({
			where: { isPublished: true },
			orderBy: { createdAt: 'asc' },
			select: { slug: true, updatedAt: true },
		});
	}
}
