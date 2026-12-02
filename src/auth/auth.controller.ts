import { Controller, Get, Post, UseGuards, Req, Body } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard } from '@nestjs/passport';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // --- web ---
  @Get('google')
  @UseGuards(AuthGuard('google'))
  googleAuth() {
    // passport 가 Google 로 리다이렉트한다
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  googleAuthRedirect(@Req() req) {
    return this.authService.socialLogin(req);
  }

  // --- mobile ---
  @Post('social-login')
  async socialLogin(@Body() body: { provider: string; token: string }) {
    return this.authService.socialLogin(body);
  }

  @Post('refresh')
  async refresh(@Body() body: { refreshToken: string }) {
    return this.authService.refresh(body);
  }

  @Post('dev-login')
  async devLogin(@Body() body: { email: string; nickname?: string }) {
    return this.authService.devLogin(body);
  }

  @Post('logout')
  async logout(@Body() body: { refreshToken: string }) {
    return this.authService.logout(body);
  }
}
