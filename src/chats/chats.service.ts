import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { publicUserSelect } from '../common/user-stats.service';

type Tx = Prisma.TransactionClient | PrismaService;

const roomInclude = {
  client: { select: publicUserSelect },
  freelancer: { select: publicUserSelect },
  project: {
    select: {
      id: true,
      title: true,
      category: true,
      budget: true,
      status: true,
      clientId: true,
      freelancerId: true,
    },
  },
} satisfies Prisma.ChatRoomInclude;

const messageSelect = {
  id: true,
  roomId: true,
  senderId: true,
  content: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

@Injectable()
export class ChatsService {
  constructor(private readonly prisma: PrismaService) {}

  /** 의뢰 + 프리랜서 조합으로 채팅방을 찾거나 만든다 */
  async ensureRoom(
    projectId: string,
    freelancerId: string,
    tx: Tx = this.prisma,
  ) {
    const project = await tx.project.findUnique({ where: { id: projectId } });
    if (!project) throw new NotFoundException('의뢰를 찾을 수 없어요');
    if (project.clientId === freelancerId) {
      throw new BadRequestException('내 의뢰에는 문의할 수 없어요');
    }
    return tx.chatRoom.upsert({
      where: { projectId_freelancerId: { projectId, freelancerId } },
      update: {},
      create: { projectId, freelancerId, clientId: project.clientId },
    });
  }

  async postSystemMessage(
    roomId: string,
    content: string,
    tx: Tx = this.prisma,
  ) {
    const now = new Date();
    await tx.message.create({ data: { roomId, content, createdAt: now } });
    await tx.chatRoom.update({
      where: { id: roomId },
      data: { lastMessageAt: now },
    });
  }

  async openRoom(userId: string, projectId: string) {
    const room = await this.ensureRoom(projectId, userId);
    return this.getRoom(userId, room.id);
  }

  private async getRoomForMember(userId: string, roomId: string) {
    const room = await this.prisma.chatRoom.findUnique({
      where: { id: roomId },
      include: roomInclude,
    });
    if (!room) throw new NotFoundException('채팅방을 찾을 수 없어요');
    if (room.clientId !== userId && room.freelancerId !== userId) {
      throw new ForbiddenException();
    }
    return room;
  }

  async getRoom(userId: string, roomId: string) {
    const room = await this.getRoomForMember(userId, roomId);
    const isClient = room.clientId === userId;
    const proposal = await this.prisma.proposal.findUnique({
      where: {
        projectId_freelancerId: {
          projectId: room.projectId,
          freelancerId: room.freelancerId,
        },
      },
      select: { id: true, price: true, durationDays: true, status: true },
    });
    return {
      id: room.id,
      project: room.project,
      myRole: isClient ? 'client' : 'freelancer',
      partner: isClient ? room.freelancer : room.client,
      proposal,
      lastMessageAt: room.lastMessageAt,
    };
  }

  async listRooms(userId: string) {
    const rooms = await this.prisma.chatRoom.findMany({
      where: { OR: [{ clientId: userId }, { freelancerId: userId }] },
      orderBy: { lastMessageAt: 'desc' },
      include: {
        ...roomInclude,
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: messageSelect,
        },
      },
    });

    return Promise.all(
      rooms.map(async (room) => {
        const isClient = room.clientId === userId;
        const readAt = isClient ? room.clientReadAt : room.freelancerReadAt;
        const unreadCount = await this.prisma.message.count({
          where: {
            roomId: room.id,
            createdAt: { gt: readAt },
            // senderId 가 NULL(시스템 메시지)인 경우도 포함해야 한다
            OR: [{ senderId: null }, { senderId: { not: userId } }],
          },
        });
        return {
          id: room.id,
          project: room.project,
          myRole: isClient ? 'client' : 'freelancer',
          partner: isClient ? room.freelancer : room.client,
          lastMessage: room.messages[0] ?? null,
          lastMessageAt: room.lastMessageAt,
          unreadCount,
        };
      }),
    );
  }

  async unreadTotal(userId: string) {
    const rooms = await this.listRooms(userId);
    return { count: rooms.reduce((sum, r) => sum + r.unreadCount, 0) };
  }

  async listMessages(
    userId: string,
    roomId: string,
    q: { after?: string; before?: string },
  ) {
    const room = await this.getRoomForMember(userId, roomId);
    const where: Prisma.MessageWhereInput = { roomId };
    let messages;
    if (q.after) {
      where.createdAt = { gt: new Date(q.after) };
      messages = await this.prisma.message.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        take: 100,
        select: messageSelect,
      });
    } else {
      if (q.before) where.createdAt = { lt: new Date(q.before) };
      messages = (
        await this.prisma.message.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: messageSelect,
        })
      ).reverse();
    }
    await this.markRead(userId, room);
    return messages;
  }

  private async markRead(
    userId: string,
    room: { id: string; clientId: string },
  ) {
    const data =
      room.clientId === userId
        ? { clientReadAt: new Date() }
        : { freelancerReadAt: new Date() };
    await this.prisma.chatRoom.update({ where: { id: room.id }, data });
  }

  async sendMessage(userId: string, roomId: string, content: string) {
    const room = await this.getRoomForMember(userId, roomId);
    const text = content.trim();
    if (!text) throw new BadRequestException('메시지를 입력해주세요');
    const now = new Date();
    const [message] = await this.prisma.$transaction([
      this.prisma.message.create({
        data: { roomId, senderId: userId, content: text, createdAt: now },
        select: messageSelect,
      }),
      this.prisma.chatRoom.update({
        where: { id: roomId },
        data: {
          lastMessageAt: now,
          ...(room.clientId === userId
            ? { clientReadAt: now }
            : { freelancerReadAt: now }),
        },
      }),
    ]);
    return message;
  }
}
