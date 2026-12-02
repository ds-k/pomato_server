import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  const jwt = new JwtService({ secret: 'test-secret' });
  const user = { id: 'u1', role: 'client', provider: 'dev' };
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(user),
      upsert: jest.fn().mockResolvedValue(user),
    },
  };
  const blacklist = new Set<string>();
  const redis = {
    isBlacklisted: jest.fn(async (t: string) => blacklist.has(t)),
    addToBlacklist: jest.fn(async (t: string) => void blacklist.add(t)),
  };

  beforeEach(async () => {
    blacklist.clear();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: JwtService, useValue: jwt },
        { provide: PrismaService, useValue: prisma },
        { provide: RedisService, useValue: redis },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  it('rotates refresh tokens and rejects reuse', async () => {
    const refreshToken = jwt.sign({ sub: 'u1', type: 'refresh' });
    const tokens = await service.refresh({ refreshToken });
    expect(tokens.access_token).toBeDefined();
    await expect(service.refresh({ refreshToken })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an access token used as refresh token', async () => {
    const accessToken = jwt.sign({ sub: 'u1', role: 'client' });
    await expect(
      service.refresh({ refreshToken: accessToken }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('hides dev-login unless enabled', async () => {
    const prev = process.env.ENABLE_DEV_LOGIN;
    process.env.ENABLE_DEV_LOGIN = 'false';
    await expect(service.devLogin({ email: 'a@b.c' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    process.env.ENABLE_DEV_LOGIN = prev;
  });
});
