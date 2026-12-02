import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/main';
import { PrismaService } from './../src/prisma/prisma.service';

/**
 * 핵심 플로우: 의뢰 등록 → 지원 → 채팅 → 수락 → 완료 → 후기
 * 로컬 Postgres/Redis 와 ENABLE_DEV_LOGIN=true 가 필요하다.
 */
describe('Pomato MVP flow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const suffix = Date.now();
  const clientEmail = `e2e-client-${suffix}@pomato.dev`;
  const freelancerEmail = `e2e-free-${suffix}@pomato.dev`;
  const otherEmail = `e2e-other-${suffix}@pomato.dev`;
  let clientToken: string;
  let freelancerToken: string;
  let otherToken: string;
  let refreshToken: string;

  const http = () => request(app.getHttpServer());
  const login = async (email: string) => {
    const res = await http()
      .post('/auth/dev-login')
      .send({ email })
      .expect(201);
    return res.body;
  };

  beforeAll(async () => {
    process.env.ENABLE_DEV_LOGIN = 'true';
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    const c = await login(clientEmail);
    clientToken = c.access_token;
    refreshToken = c.refresh_token;
    freelancerToken = (await login(freelancerEmail)).access_token;
    otherToken = (await login(otherEmail)).access_token;
  });

  afterAll(async () => {
    if (!app) return;
    await prisma.user.deleteMany({
      where: { email: { in: [clientEmail, freelancerEmail, otherEmail] } },
    });
    await app.close();
  });

  it('rejects refresh token as access token and rotates refresh tokens', async () => {
    await http()
      .get('/users/me')
      .set('Authorization', `Bearer ${refreshToken}`)
      .expect(401);
    const res = await http()
      .post('/auth/refresh')
      .send({ refreshToken })
      .expect(201);
    expect(res.body.access_token).toBeDefined();
    // 사용한 refresh token 은 재사용 불가
    await http().post('/auth/refresh').send({ refreshToken }).expect(401);
  });

  it('updates my profile', async () => {
    const res = await http()
      .patch('/users/me')
      .set('Authorization', `Bearer ${freelancerToken}`)
      .send({
        nickname: '테스트프리',
        role: 'freelancer',
        skills: ['Figma', 'Figma', ' 로고 '],
      })
      .expect(200);
    expect(res.body.skills).toEqual(['Figma', '로고']);
    expect(res.body.stats.completedCount).toBe(0);
  });

  it('runs the full project lifecycle', async () => {
    // 1. 의뢰 등록 (검증 실패 케이스 포함)
    await http()
      .post('/projects')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ title: 'x', description: 'short', category: 'NOPE', budget: -1 })
      .expect(400);
    const created = await http()
      .post('/projects')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        title: 'e2e 로고 디자인',
        description: '테스트용 로고 디자인 의뢰입니다. 귀엽게 부탁드려요.',
        category: 'DESIGN',
        budget: 300000,
        negotiable: true,
      })
      .expect(201);
    const projectId = created.body.id;
    expect(created.body.isOwner).toBe(true);
    expect(created.body.status).toBe('OPEN');

    // 2. 비로그인 목록/검색
    const list = await http()
      .get('/projects')
      .query({ q: 'e2e 로고', category: 'DESIGN' })
      .expect(200);
    expect(list.body.items.map((p) => p.id)).toContain(projectId);

    // 3. 관심
    const liked = await http()
      .post(`/projects/${projectId}/like`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .expect(201);
    expect(liked.body).toEqual({ isLiked: true, likeCount: 1 });

    // 4. 본인 의뢰 지원 불가, 프리랜서 지원
    await http()
      .post(`/projects/${projectId}/proposals`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ price: 1, durationDays: 1, message: '내가 내 의뢰에 지원해봄' })
      .expect(400);
    const proposal = await http()
      .post(`/projects/${projectId}/proposals`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .send({
        price: 280000,
        durationDays: 7,
        message: '열심히 하겠습니다! 포트폴리오 참고해주세요.',
      })
      .expect(201);
    expect(proposal.body.chatRoomId).toBeDefined();
    await http()
      .post(`/projects/${projectId}/proposals`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .send({
        price: 280000,
        durationDays: 7,
        message: '중복 지원 시도입니다 하하',
      })
      .expect(409);
    const other = await http()
      .post(`/projects/${projectId}/proposals`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        price: 250000,
        durationDays: 5,
        message: '저도 지원합니다. 빠르게 해드려요.',
      })
      .expect(201);

    // 5. 지원서 목록은 의뢰인만
    await http()
      .get(`/projects/${projectId}/proposals`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .expect(403);
    const proposals = await http()
      .get(`/projects/${projectId}/proposals`)
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(200);
    expect(proposals.body).toHaveLength(2);

    // 6. 채팅: 의뢰인 안읽음 → 메시지 전송 → 폴링
    const roomId = proposal.body.chatRoomId;
    const unread = await http()
      .get('/chats/unread-count')
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(200);
    expect(unread.body.count).toBeGreaterThanOrEqual(1);
    const msgs = await http()
      .get(`/chats/${roomId}/messages`)
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(200);
    expect(msgs.body[0].senderId).toBeNull(); // 시스템 메시지
    const since = msgs.body[msgs.body.length - 1].createdAt;
    await http()
      .post(`/chats/${roomId}/messages`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ content: '안녕하세요!' })
      .expect(201);
    const polled = await http()
      .get(`/chats/${roomId}/messages`)
      .query({ after: since })
      .set('Authorization', `Bearer ${freelancerToken}`)
      .expect(200);
    expect(polled.body.map((m) => m.content)).toEqual(['안녕하세요!']);
    await http()
      .get(`/chats/${roomId}/messages`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(403);
    const rooms = await http()
      .get('/chats')
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(200);
    expect(rooms.body.find((r) => r.id === roomId).partner.nickname).toBe(
      '테스트프리',
    );

    // 7. 수락 → 다른 지원 자동 거절
    await http()
      .post(`/proposals/${proposal.body.id}/accept`)
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(201);
    await http()
      .post(`/proposals/${other.body.id}/accept`)
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(400);
    const detail = await http()
      .get(`/projects/${projectId}`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .expect(200);
    expect(detail.body.status).toBe('IN_PROGRESS');
    expect(detail.body.isAssignee).toBe(true);
    expect(detail.body.myChatRoomId).toBe(roomId);
    const mine = await http()
      .get('/proposals/mine')
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200);
    expect(mine.body[0].status).toBe('REJECTED');

    // 8. 완료 전 후기 불가 → 완료 → 후기
    await http()
      .post(`/projects/${projectId}/reviews`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ rating: 5, content: '최고예요 최고' })
      .expect(400);
    await http()
      .post(`/projects/${projectId}/complete`)
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(201);
    await http()
      .post(`/projects/${projectId}/reviews`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ rating: 5, content: '최고예요 최고' })
      .expect(201);
    await http()
      .post(`/projects/${projectId}/reviews`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ rating: 1, content: '참여 안했지만 후기' })
      .expect(403);

    const freelancerId = detail.body.freelancerId;
    const profile = await http().get(`/users/${freelancerId}`).expect(200);
    expect(profile.body.stats).toMatchObject({
      ratingAvg: 5,
      reviewCount: 1,
      completedCount: 1,
    });
    expect(profile.body.reviews[0].content).toBe('최고예요 최고');

    const assigned = await http()
      .get('/projects/mine')
      .query({ type: 'freelancer' })
      .set('Authorization', `Bearer ${freelancerToken}`)
      .expect(200);
    expect(assigned.body.map((p) => p.id)).toContain(projectId);
  });
});
