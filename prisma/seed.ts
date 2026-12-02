import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const days = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
const ago = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000);

async function upsertUser(data: {
  email: string;
  nickname: string;
  role: string;
  bio: string;
  skills: string[];
}) {
  return prisma.user.upsert({
    where: { email: data.email },
    update: { skills: data.skills, bio: data.bio, role: data.role },
    create: {
      ...data,
      provider: 'dev',
      providerId: `dev_${data.email}`,
    },
  });
}

async function main() {
  const client = await upsertUser({
    email: 'client@pomato.dev',
    nickname: '동네빵집사장',
    role: 'client',
    bio: '성수동에서 작은 베이커리를 운영하고 있어요.',
    skills: [],
  });
  const designer = await upsertUser({
    email: 'designer@pomato.dev',
    nickname: '포근한디자이너',
    role: 'freelancer',
    bio: '브랜딩·로고 디자인 7년차입니다. 작은 가게의 첫 인상을 만들어 드려요.',
    skills: ['로고', '브랜딩', 'Figma', '패키지'],
  });
  const dev = await upsertUser({
    email: 'dev@pomato.dev',
    nickname: '부지런한개발자',
    role: 'freelancer',
    bio: '랜딩페이지, 쇼핑몰 커스텀, 간단한 앱까지 빠르게 만들어 드립니다.',
    skills: ['React', 'Flutter', 'NestJS', '카페24'],
  });

  // 재실행 시 중복 방지: 시드 유저의 의뢰는 초기화
  await prisma.project.deleteMany({
    where: { clientId: { in: [client.id, designer.id, dev.id] } },
  });

  const projects = [
    {
      title: '베이커리 로고 리뉴얼 해주실 분',
      description:
        '오픈 5년차 동네 빵집입니다. 기존 로고가 너무 오래돼서 따뜻하고 귀여운 느낌으로 리뉴얼하고 싶어요. 간판, 스티커, 쇼핑백에 쓸 예정입니다.',
      category: 'DESIGN',
      budget: 400000,
      negotiable: true,
      deadline: days(21),
      clientId: client.id,
      createdAt: ago(30),
    },
    {
      title: '스마트스토어 상세페이지 3개 제작',
      description:
        '수제 잼 브랜드 상세페이지 3개 제작 부탁드립니다. 사진은 준비되어 있고, 카피라이팅까지 같이 해주시면 좋아요.',
      category: 'DESIGN',
      budget: 600000,
      negotiable: false,
      deadline: days(14),
      clientId: client.id,
      createdAt: ago(60 * 5),
    },
    {
      title: '예약 기능 있는 매장 홈페이지',
      description:
        '네이버 예약 대신 자체 예약을 받고 싶어요. 메뉴 소개, 위치, 예약 신청 폼 정도면 충분합니다. 관리자 페이지에서 예약 확인 가능해야 해요.',
      category: 'DEVELOPMENT',
      budget: 1500000,
      negotiable: true,
      deadline: days(30),
      clientId: client.id,
      createdAt: ago(60 * 26),
    },
    {
      title: '인스타 릴스 영상 편집 (월 8개)',
      description:
        '촬영본 드리면 15~30초 릴스로 편집해 주실 분 구해요. 자막, 음악 포함. 장기로 함께하실 분 환영합니다.',
      category: 'VIDEO',
      budget: 320000,
      negotiable: true,
      deadline: null,
      clientId: designer.id,
      createdAt: ago(60 * 2),
    },
    {
      title: '메뉴판 영문 번역',
      description:
        '외국인 손님이 늘어서 메뉴판(약 40개 품목)과 간단한 안내문을 영어로 번역하려고 해요.',
      category: 'TRANSLATION',
      budget: 80000,
      negotiable: false,
      deadline: days(7),
      clientId: dev.id,
      createdAt: ago(60 * 48),
    },
    {
      title: '오픈 이벤트 블로그 체험단 운영',
      description:
        '새로 여는 카페 블로그 체험단 10명 모집부터 리뷰 관리까지 대행해 주실 마케터님 찾습니다.',
      category: 'MARKETING',
      budget: 500000,
      negotiable: true,
      deadline: days(10),
      clientId: client.id,
      createdAt: ago(60 * 72),
    },
  ];

  const created: { id: string }[] = [];
  for (const p of projects)
    created.push(await prisma.project.create({ data: p }));

  // 진행 → 완료 → 후기 예시
  const done = await prisma.project.create({
    data: {
      title: '가게 명함 디자인',
      description:
        '심플하고 따뜻한 느낌의 명함 디자인 부탁드립니다. 앞뒤 양면.',
      category: 'DESIGN',
      budget: 120000,
      clientId: client.id,
      freelancerId: designer.id,
      status: 'COMPLETED',
      createdAt: ago(60 * 24 * 20),
    },
  });
  await prisma.proposal.create({
    data: {
      projectId: done.id,
      freelancerId: designer.id,
      price: 120000,
      durationDays: 5,
      message:
        '비슷한 작업 경험이 많아요. 시안 2개 드리고 수정 3회까지 가능합니다.',
      status: 'ACCEPTED',
    },
  });
  await prisma.review.createMany({
    data: [
      {
        projectId: done.id,
        authorId: client.id,
        targetId: designer.id,
        rating: 5,
        content:
          '소통이 정말 빠르고 결과물도 너무 마음에 들어요. 다음에도 부탁드릴게요!',
      },
      {
        projectId: done.id,
        authorId: designer.id,
        targetId: client.id,
        rating: 5,
        content: '요구사항을 명확하게 정리해 주셔서 작업하기 편했어요.',
      },
    ],
  });

  // 지원 + 채팅 예시
  const logo = created[0];
  await prisma.proposal.create({
    data: {
      projectId: logo.id,
      freelancerId: designer.id,
      price: 380000,
      durationDays: 10,
      message:
        '안녕하세요! 베이커리 브랜딩 포트폴리오가 여러 개 있어요. 시안 3종 + 응용 디자인(스티커, 쇼핑백)까지 해드릴게요.',
    },
  });
  const room = await prisma.chatRoom.create({
    data: {
      projectId: logo.id,
      clientId: client.id,
      freelancerId: designer.id,
      lastMessageAt: ago(5),
    },
  });
  await prisma.message.createMany({
    data: [
      {
        roomId: room.id,
        content: '📮 지원서가 도착했어요\n제안 금액 380,000원 · 작업 기간 10일',
        createdAt: ago(20),
      },
      {
        roomId: room.id,
        senderId: designer.id,
        content:
          '안녕하세요 사장님! 혹시 지금 쓰시는 로고 파일 받아볼 수 있을까요?',
        createdAt: ago(10),
      },
      {
        roomId: room.id,
        senderId: client.id,
        content: '네 내일 오전에 보내드릴게요 😊',
        createdAt: ago(5),
      },
    ],
  });

  console.log('✅ 시드 완료');
  console.log('  의뢰인     client@pomato.dev');
  console.log('  디자이너   designer@pomato.dev');
  console.log('  개발자     dev@pomato.dev');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
