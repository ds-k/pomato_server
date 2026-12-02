import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  publicUserSelect,
  UserStatsService,
} from '../common/user-stats.service';
import {
  CreateProjectDto,
  ListProjectsQuery,
  UpdateProjectDto,
} from './dto/project.dto';

export const projectListInclude = {
  client: { select: { id: true, nickname: true, profileImage: true } },
  _count: { select: { proposals: true, likes: true, chatRooms: true } },
} satisfies Prisma.ProjectInclude;

type ProjectWithCounts = Prisma.ProjectGetPayload<{
  include: typeof projectListInclude;
}>;

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stats: UserStatsService,
  ) {}

  async toListItems(projects: ProjectWithCounts[], userId?: string) {
    let likedIds = new Set<string>();
    if (userId && projects.length) {
      const likes = await this.prisma.projectLike.findMany({
        where: { userId, projectId: { in: projects.map((p) => p.id) } },
        select: { projectId: true },
      });
      likedIds = new Set(likes.map((l) => l.projectId));
    }
    return projects.map(({ _count, description, ...p }) => ({
      ...p,
      summary: description.slice(0, 80),
      proposalCount: _count.proposals,
      likeCount: _count.likes,
      chatCount: _count.chatRooms,
      isLiked: likedIds.has(p.id),
    }));
  }

  async list(q: ListProjectsQuery, userId?: string) {
    const take = q.limit ?? 20;
    const where: Prisma.ProjectWhereInput = {};
    if (!q.status) where.status = 'OPEN';
    else if (q.status !== 'all') where.status = q.status as any;
    if (q.category) where.category = q.category;
    if (q.q?.trim()) {
      const term = q.q.trim();
      where.OR = [
        { title: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
      ];
    }
    const rows = await this.prisma.project.findMany({
      where,
      include: projectListInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    return {
      items: await this.toListItems(page, userId),
      nextCursor: hasMore ? page[page.length - 1].id : null,
    };
  }

  async get(id: string, userId?: string) {
    const project = await this.prisma.project
      .update({
        where: { id },
        data: { viewCount: { increment: 1 } },
        include: {
          client: { select: publicUserSelect },
          freelancer: { select: publicUserSelect },
          _count: { select: { proposals: true, likes: true, chatRooms: true } },
        },
      })
      .catch((e) => {
        if (e?.code === 'P2025')
          throw new NotFoundException('의뢰를 찾을 수 없어요');
        throw e;
      });

    const [clientStats, liked, myProposal, myReview, myRoom] =
      await Promise.all([
        this.stats.getStats(project.clientId),
        userId
          ? this.prisma.projectLike.findUnique({
              where: { userId_projectId: { userId, projectId: id } },
            })
          : null,
        userId
          ? this.prisma.proposal.findUnique({
              where: {
                projectId_freelancerId: { projectId: id, freelancerId: userId },
              },
            })
          : null,
        userId
          ? this.prisma.review.findUnique({
              where: {
                projectId_authorId: { projectId: id, authorId: userId },
              },
              select: { id: true, rating: true },
            })
          : null,
        userId
          ? this.prisma.chatRoom.findUnique({
              where: {
                projectId_freelancerId: { projectId: id, freelancerId: userId },
              },
              select: { id: true },
            })
          : null,
      ]);

    const { _count, ...rest } = project;
    return {
      ...rest,
      client: { ...project.client, stats: clientStats },
      proposalCount: _count.proposals,
      likeCount: _count.likes,
      chatCount: _count.chatRooms,
      isLiked: !!liked,
      isOwner: userId === project.clientId,
      isAssignee: !!userId && userId === project.freelancerId,
      myProposal,
      myReview,
      myChatRoomId: myRoom?.id ?? null,
    };
  }

  async create(userId: string, dto: CreateProjectDto) {
    const project = await this.prisma.project.create({
      data: {
        title: dto.title.trim(),
        description: dto.description.trim(),
        category: dto.category,
        budget: dto.budget,
        negotiable: dto.negotiable ?? false,
        deadline: dto.deadline ? new Date(dto.deadline) : null,
        clientId: userId,
      },
    });
    return this.get(project.id, userId);
  }

  async getOwned(userId: string, id: string) {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project) throw new NotFoundException('의뢰를 찾을 수 없어요');
    if (project.clientId !== userId)
      throw new ForbiddenException('내 의뢰가 아니에요');
    return project;
  }

  async update(userId: string, id: string, dto: UpdateProjectDto) {
    const project = await this.getOwned(userId, id);
    if (project.status !== 'OPEN') {
      throw new BadRequestException('모집중인 의뢰만 수정할 수 있어요');
    }
    await this.prisma.project.update({
      where: { id },
      data: {
        title: dto.title?.trim(),
        description: dto.description?.trim(),
        category: dto.category,
        budget: dto.budget,
        negotiable: dto.negotiable,
        deadline:
          dto.deadline === undefined
            ? undefined
            : dto.deadline
              ? new Date(dto.deadline)
              : null,
      },
    });
    return this.get(id, userId);
  }

  async remove(userId: string, id: string) {
    const project = await this.getOwned(userId, id);
    if (project.status === 'IN_PROGRESS') {
      throw new BadRequestException('진행중인 의뢰는 삭제할 수 없어요');
    }
    await this.prisma.project.delete({ where: { id } });
    return { ok: true };
  }

  async like(userId: string, projectId: string, on: boolean) {
    const exists = await this.prisma.project.count({
      where: { id: projectId },
    });
    if (!exists) throw new NotFoundException('의뢰를 찾을 수 없어요');
    if (on) {
      await this.prisma.projectLike.upsert({
        where: { userId_projectId: { userId, projectId } },
        update: {},
        create: { userId, projectId },
      });
    } else {
      await this.prisma.projectLike.deleteMany({
        where: { userId, projectId },
      });
    }
    const likeCount = await this.prisma.projectLike.count({
      where: { projectId },
    });
    return { isLiked: on, likeCount };
  }

  async mine(userId: string, type: 'client' | 'freelancer' | 'liked') {
    const where: Prisma.ProjectWhereInput =
      type === 'client'
        ? { clientId: userId }
        : type === 'freelancer'
          ? { freelancerId: userId }
          : { likes: { some: { userId } } };
    const rows = await this.prisma.project.findMany({
      where,
      include: projectListInclude,
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
    return this.toListItems(rows, userId);
  }
}
