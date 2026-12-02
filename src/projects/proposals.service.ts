import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ChatsService } from '../chats/chats.service';
import {
  publicUserSelect,
  UserStatsService,
} from '../common/user-stats.service';
import { CreateProposalDto, CreateReviewDto } from './dto/project.dto';

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

@Injectable()
export class ProposalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chats: ChatsService,
    private readonly stats: UserStatsService,
  ) {}

  async create(userId: string, projectId: string, dto: CreateProposalDto) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) throw new NotFoundException('의뢰를 찾을 수 없어요');
    if (project.clientId === userId) {
      throw new BadRequestException('내 의뢰에는 지원할 수 없어요');
    }
    if (project.status !== 'OPEN') {
      throw new BadRequestException('모집이 끝난 의뢰예요');
    }
    const existing = await this.prisma.proposal.findUnique({
      where: { projectId_freelancerId: { projectId, freelancerId: userId } },
    });
    if (existing && existing.status !== 'WITHDRAWN') {
      throw new ConflictException('이미 지원한 의뢰예요');
    }

    return this.prisma.$transaction(async (tx) => {
      const data = {
        price: dto.price,
        durationDays: dto.durationDays,
        message: dto.message.trim(),
        status: 'PENDING' as const,
      };
      const proposal = existing
        ? await tx.proposal.update({ where: { id: existing.id }, data })
        : await tx.proposal.create({
            data: { ...data, projectId, freelancerId: userId },
          });
      const room = await this.chats.ensureRoom(projectId, userId, tx);
      await this.chats.postSystemMessage(
        room.id,
        `📮 지원서가 도착했어요\n제안 금액 ${won(dto.price)} · 작업 기간 ${dto.durationDays}일\n\n${data.message}`,
        tx,
      );
      return { ...proposal, chatRoomId: room.id };
    });
  }

  async listForProject(userId: string, projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) throw new NotFoundException('의뢰를 찾을 수 없어요');
    if (project.clientId !== userId)
      throw new ForbiddenException('내 의뢰가 아니에요');

    const proposals = await this.prisma.proposal.findMany({
      where: { projectId, status: { not: 'WITHDRAWN' } },
      orderBy: { createdAt: 'desc' },
      include: { freelancer: { select: publicUserSelect } },
    });
    const ratings = await this.stats.getRatingMap(
      proposals.map((p) => p.freelancerId),
    );
    const rooms = await this.prisma.chatRoom.findMany({
      where: { projectId },
      select: { id: true, freelancerId: true },
    });
    const roomMap = new Map(rooms.map((r) => [r.freelancerId, r.id]));
    return proposals.map((p) => ({
      ...p,
      freelancer: {
        ...p.freelancer,
        ratingAvg: ratings.get(p.freelancerId)?.ratingAvg ?? null,
        reviewCount: ratings.get(p.freelancerId)?.reviewCount ?? 0,
      },
      chatRoomId: roomMap.get(p.freelancerId) ?? null,
    }));
  }

  mine(userId: string) {
    return this.prisma.proposal.findMany({
      where: { freelancerId: userId, status: { not: 'WITHDRAWN' } },
      orderBy: { createdAt: 'desc' },
      include: {
        project: {
          select: {
            id: true,
            title: true,
            category: true,
            budget: true,
            status: true,
            freelancerId: true,
            client: {
              select: { id: true, nickname: true, profileImage: true },
            },
          },
        },
      },
    });
  }

  private async getForOwner(userId: string, proposalId: string) {
    const proposal = await this.prisma.proposal.findUnique({
      where: { id: proposalId },
      include: { project: true },
    });
    if (!proposal) throw new NotFoundException('지원서를 찾을 수 없어요');
    if (proposal.project.clientId !== userId) {
      throw new ForbiddenException('내 의뢰의 지원서가 아니에요');
    }
    return proposal;
  }

  async accept(userId: string, proposalId: string) {
    const proposal = await this.getForOwner(userId, proposalId);
    if (proposal.project.status !== 'OPEN') {
      throw new BadRequestException('이미 진행중이거나 마감된 의뢰예요');
    }
    if (proposal.status !== 'PENDING') {
      throw new BadRequestException('대기중인 지원서만 선택할 수 있어요');
    }

    await this.prisma.$transaction(async (tx) => {
      // 동시 수락 방지: OPEN 상태일 때만 갱신
      const updated = await tx.project.updateMany({
        where: { id: proposal.projectId, status: 'OPEN' },
        data: { status: 'IN_PROGRESS', freelancerId: proposal.freelancerId },
      });
      if (updated.count === 0) {
        throw new BadRequestException('이미 진행중이거나 마감된 의뢰예요');
      }
      await tx.proposal.update({
        where: { id: proposalId },
        data: { status: 'ACCEPTED' },
      });
      await tx.proposal.updateMany({
        where: {
          projectId: proposal.projectId,
          id: { not: proposalId },
          status: 'PENDING',
        },
        data: { status: 'REJECTED' },
      });
      const room = await this.chats.ensureRoom(
        proposal.projectId,
        proposal.freelancerId,
        tx,
      );
      await this.chats.postSystemMessage(
        room.id,
        `🤝 의뢰인이 지원을 수락했어요!\n이제 작업을 시작해 보세요. 완료되면 의뢰인이 '작업 완료'를 눌러주세요.`,
        tx,
      );
    });
    return { ok: true };
  }

  async reject(userId: string, proposalId: string) {
    const proposal = await this.getForOwner(userId, proposalId);
    if (proposal.status !== 'PENDING') {
      throw new BadRequestException('대기중인 지원서만 거절할 수 있어요');
    }
    await this.prisma.proposal.update({
      where: { id: proposalId },
      data: { status: 'REJECTED' },
    });
    return { ok: true };
  }

  async withdraw(userId: string, proposalId: string) {
    const proposal = await this.prisma.proposal.findUnique({
      where: { id: proposalId },
    });
    if (!proposal) throw new NotFoundException('지원서를 찾을 수 없어요');
    if (proposal.freelancerId !== userId) throw new ForbiddenException();
    if (proposal.status !== 'PENDING') {
      throw new BadRequestException('대기중인 지원서만 취소할 수 있어요');
    }
    await this.prisma.proposal.update({
      where: { id: proposalId },
      data: { status: 'WITHDRAWN' },
    });
    return { ok: true };
  }

  async complete(userId: string, projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) throw new NotFoundException('의뢰를 찾을 수 없어요');
    if (project.clientId !== userId)
      throw new ForbiddenException('내 의뢰가 아니에요');
    if (project.status !== 'IN_PROGRESS' || !project.freelancerId) {
      throw new BadRequestException('진행중인 의뢰만 완료할 수 있어요');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: projectId },
        data: { status: 'COMPLETED' },
      });
      const room = await this.chats.ensureRoom(
        projectId,
        project.freelancerId!,
        tx,
      );
      await this.chats.postSystemMessage(
        room.id,
        '🎉 작업이 완료되었어요! 서로에게 후기를 남겨주세요.',
        tx,
      );
    });
    return { ok: true };
  }

  async close(userId: string, projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) throw new NotFoundException('의뢰를 찾을 수 없어요');
    if (project.clientId !== userId)
      throw new ForbiddenException('내 의뢰가 아니에요');
    if (project.status !== 'OPEN') {
      throw new BadRequestException('모집중인 의뢰만 마감할 수 있어요');
    }
    await this.prisma.$transaction([
      this.prisma.project.update({
        where: { id: projectId },
        data: { status: 'CANCELLED' },
      }),
      this.prisma.proposal.updateMany({
        where: { projectId, status: 'PENDING' },
        data: { status: 'REJECTED' },
      }),
    ]);
    return { ok: true };
  }

  async review(userId: string, projectId: string, dto: CreateReviewDto) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) throw new NotFoundException('의뢰를 찾을 수 없어요');
    if (project.status !== 'COMPLETED' || !project.freelancerId) {
      throw new BadRequestException('완료된 의뢰에만 후기를 남길 수 있어요');
    }
    let targetId: string;
    if (userId === project.clientId) targetId = project.freelancerId;
    else if (userId === project.freelancerId) targetId = project.clientId;
    else throw new ForbiddenException('참여한 의뢰가 아니에요');

    try {
      return await this.prisma.review.create({
        data: {
          projectId,
          authorId: userId,
          targetId,
          rating: dto.rating,
          content: dto.content.trim(),
        },
      });
    } catch (e: any) {
      if (e?.code === 'P2002')
        throw new ConflictException('이미 후기를 남겼어요');
      throw e;
    }
  }
}
