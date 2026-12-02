# pomato_server

포마토(소규모 외주 플랫폼) API 서버 — NestJS + Prisma(PostgreSQL) + Redis

## 스택

Node.js 26 (LTS) · NestJS 12 · Prisma 7 (`prisma-client` 생성기 + `@prisma/adapter-pg`) · TypeScript 6 · Redis 6 클라이언트 · Jest 30 · oxlint

## 실행

```bash
nvm use                              # .nvmrc → Node 26 (Jest 의 require(esm) 지원에 24.9+ 필요)
docker compose up -d                 # postgres, redis
cp .env.example .env.development
npm install                          # postinstall 에서 prisma generate 실행
npx prisma migrate dev               # 스키마 반영
npx prisma db seed                   # 샘플 데이터 (client@ / designer@ / dev@pomato.dev)
npm run start:dev                    # http://localhost:3000
npm test                             # 단위 테스트
npm run test:e2e                     # 핵심 플로우 e2e (로컬 DB/Redis 필요)
npm run lint                         # oxlint (type-aware)
```

### 업그레이드 메모

- **NestJS 12 는 ESM 전용**입니다. 이 프로젝트는 공식 스타터처럼 CommonJS 로 빌드하고 Node 의 `require(esm)` 으로 불러옵니다. Jest 는 `--experimental-vm-modules` 로 실행합니다.
- **Prisma 7**: DB URL 은 `schema.prisma` 가 아니라 `prisma.config.ts` 에서 읽고, 클라이언트는 `src/generated/prisma` 에 생성됩니다(git 제외). 코드는 `../generated/prisma/client` 에서 import 합니다.
- **npm 의 install script 허용 목록**: `package.json` 의 `allowScripts` 에 bcrypt / prisma / swc / esbuild 등을 등록해 두었습니다. 패키지 버전을 올리면 `npm install-scripts approve <pkg>` 로 다시 허용해야 합니다.
- ESLint 대신 Nest 12 스타터 기본값인 **oxlint** 를 사용합니다.

`ENABLE_DEV_LOGIN=true` 이면 `POST /auth/dev-login { email }` 으로 소셜 키 없이 로그인할 수 있습니다. **운영 환경에서는 꺼야 합니다.**

## 도메인

| 모델 | 설명 |
| --- | --- |
| `User` | 의뢰인/프리랜서 공용 계정. `role` 은 주 사용 목적일 뿐, 누구나 의뢰·지원 가능 |
| `Project` | 의뢰. `OPEN`(모집중) → `IN_PROGRESS`(진행중) → `COMPLETED`(완료) / `CANCELLED`(마감) |
| `Proposal` | 지원서. 의뢰당 1인 1개. 수락 시 나머지는 자동 거절 |
| `ChatRoom` / `Message` | 의뢰 × 프리랜서 1:1 채팅. `senderId = null` 은 시스템 메시지 |
| `Review` | 완료된 의뢰에 대해 의뢰인 ↔ 프리랜서 상호 후기 (1회) |
| `ProjectLike` | 관심 의뢰 |

## API

인증: `Authorization: Bearer <access_token>` (🔒 필수, 🔓 선택)

### Auth
- `POST /auth/social-login` `{ provider: 'google'|'apple', token }`
- `POST /auth/refresh` `{ refreshToken }` — refresh token rotation (사용한 토큰은 블랙리스트)
- `POST /auth/logout` `{ refreshToken }`
- `POST /auth/dev-login` `{ email, nickname? }` — 개발용

### Users
- 🔒 `GET /users/me` / `PATCH /users/me` `{ nickname, bio, role, skills[], profileImage }`
- `GET /users/:id` — 공개 프로필 + 통계 + 최근 후기
- `GET /users/:id/reviews`

### Projects
- `GET /projects/categories`
- 🔓 `GET /projects?category=&q=&status=&cursor=&limit=` → `{ items, nextCursor }`
- 🔓 `GET /projects/:id`
- 🔒 `POST /projects` / `PATCH /projects/:id` / `DELETE /projects/:id`
- 🔒 `GET /projects/mine?type=client|freelancer|liked`
- 🔒 `POST|DELETE /projects/:id/like`
- 🔒 `POST /projects/:id/proposals` `{ price, durationDays, message }` — 지원 + 채팅방 생성
- 🔒 `GET /projects/:id/proposals` — 의뢰인만
- 🔒 `POST /projects/:id/complete` — 진행중 → 완료 (의뢰인)
- 🔒 `POST /projects/:id/close` — 모집 마감 (의뢰인)
- 🔒 `POST /projects/:id/reviews` `{ rating, content }`

### Proposals
- 🔒 `GET /proposals/mine`
- 🔒 `POST /proposals/:id/accept` / `POST /proposals/:id/reject` — 의뢰인
- 🔒 `DELETE /proposals/:id` — 지원 취소 (프리랜서)

### Chats (MVP: 폴링)
- 🔒 `GET /chats` / `GET /chats/unread-count`
- 🔒 `POST /chats` `{ projectId }` — 지원 전 문의하기
- 🔒 `GET /chats/:id`
- 🔒 `GET /chats/:id/messages?after=ISO|before=ISO`
- 🔒 `POST /chats/:id/messages` `{ content }`
