import { defineConfig } from 'prisma/config';

// Prisma 7 은 .env 를 자동으로 읽지 않으므로 Nest 와 같은 규칙으로 로드한다
for (const file of [`.env.${process.env.NODE_ENV || 'development'}`, '.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // 파일이 없으면 무시
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
