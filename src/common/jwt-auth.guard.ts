import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export interface AuthUser {
  id: string;
  role?: string | null;
}

function extractToken(req: any): string | null {
  const header: string | undefined = req.headers?.authorization;
  if (!header) return null;
  const [type, token] = header.split(' ');
  if (type !== 'Bearer' || !token) return null;
  return token;
}

/** Access Token 필수 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const token = extractToken(req);
    if (!token) throw new UnauthorizedException('No access token');
    try {
      const payload = this.jwtService.verify(token);
      if (payload.type === 'refresh') {
        throw new UnauthorizedException('Refresh token cannot be used here');
      }
      req.user = { id: payload.sub, role: payload.role } as AuthUser;
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}

/** 로그인 했으면 req.user 채우고, 아니면 통과 (비로그인 둘러보기용) */
@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const token = extractToken(req);
    if (!token) return true;
    try {
      const payload = this.jwtService.verify(token);
      if (payload.type !== 'refresh') {
        req.user = { id: payload.sub, role: payload.role } as AuthUser;
      }
    } catch {
      // 만료된 토큰이면 401을 돌려 클라이언트가 갱신하게 한다
      throw new UnauthorizedException('Invalid or expired access token');
    }
    return true;
  }
}
