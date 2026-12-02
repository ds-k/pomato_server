import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** 목록/상세에 공통으로 쓰는 공개 유저 필드 */
export const publicUserSelect = {
  id: true,
  nickname: true,
  profileImage: true,
  role: true,
  bio: true,
  skills: true,
  joinedAt: true,
} satisfies Prisma.UserSelect;

export interface UserStats {
  ratingAvg: number | null;
  reviewCount: number;
  completedCount: number; // 프리랜서로 완료한 의뢰
  postedCount: number; // 의뢰인으로 올린 의뢰
}

@Injectable()
export class UserStatsService {
  constructor(private readonly prisma: PrismaService) {}

  async getStats(userId: string): Promise<UserStats> {
    const [agg, completedCount, postedCount] = await Promise.all([
      this.prisma.review.aggregate({
        where: { targetId: userId },
        _avg: { rating: true },
        _count: true,
      }),
      this.prisma.project.count({
        where: { freelancerId: userId, status: 'COMPLETED' },
      }),
      this.prisma.project.count({ where: { clientId: userId } }),
    ]);
    return {
      ratingAvg:
        agg._avg.rating == null ? null : Math.round(agg._avg.rating * 10) / 10,
      reviewCount: agg._count,
      completedCount,
      postedCount,
    };
  }

  async getRatingMap(
    userIds: string[],
  ): Promise<Map<string, { ratingAvg: number | null; reviewCount: number }>> {
    const map = new Map<
      string,
      { ratingAvg: number | null; reviewCount: number }
    >();
    if (userIds.length === 0) return map;
    const rows = await this.prisma.review.groupBy({
      by: ['targetId'],
      where: { targetId: { in: userIds } },
      _avg: { rating: true },
      _count: true,
    });
    for (const r of rows) {
      map.set(r.targetId, {
        ratingAvg:
          r._avg.rating == null ? null : Math.round(r._avg.rating * 10) / 10,
        reviewCount: r._count,
      });
    }
    return map;
  }
}
