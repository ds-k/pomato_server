import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  publicUserSelect,
  UserStatsService,
} from '../common/user-stats.service';
import { UpdateMeDto } from './dto/update-me.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stats: UserStatsService,
  ) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { ...publicUserSelect, email: true, provider: true },
    });
    if (!user) throw new NotFoundException('사용자를 찾을 수 없어요');
    return { ...user, stats: await this.stats.getStats(userId) };
  }

  async updateMe(userId: string, dto: UpdateMeDto) {
    const skills = dto.skills
      ? [...new Set(dto.skills.map((s) => s.trim()).filter(Boolean))]
      : undefined;
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        nickname: dto.nickname?.trim(),
        bio: dto.bio,
        role: dto.role,
        skills,
        profileImage: dto.profileImage,
      },
    });
    return this.getMe(userId);
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: publicUserSelect,
    });
    if (!user) throw new NotFoundException('사용자를 찾을 수 없어요');
    const [stats, reviews] = await Promise.all([
      this.stats.getStats(userId),
      this.getReviews(userId, 5),
    ]);
    return { ...user, stats, reviews };
  }

  getReviews(userId: string, take = 30) {
    return this.prisma.review.findMany({
      where: { targetId: userId },
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        id: true,
        rating: true,
        content: true,
        createdAt: true,
        author: { select: { id: true, nickname: true, profileImage: true } },
        project: { select: { id: true, title: true } },
      },
    });
  }
}
