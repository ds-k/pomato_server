import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let controller: AuthController;
  const authService = { devLogin: jest.fn(), refresh: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('delegates dev-login to the service', async () => {
    authService.devLogin.mockResolvedValue({ access_token: 'a' });
    await expect(controller.devLogin({ email: 'a@b.c' })).resolves.toEqual({
      access_token: 'a',
    });
    expect(authService.devLogin).toHaveBeenCalledWith({ email: 'a@b.c' });
  });
});
