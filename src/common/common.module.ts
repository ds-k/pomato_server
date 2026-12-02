import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtAuthGuard, OptionalJwtAuthGuard } from './jwt-auth.guard';
import { UserStatsService } from './user-stats.service';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get('JWT_SECRET'),
        signOptions: { expiresIn: '1h' },
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [JwtAuthGuard, OptionalJwtAuthGuard, UserStatsService],
  exports: [JwtModule, JwtAuthGuard, OptionalJwtAuthGuard, UserStatsService],
})
export class CommonModule {}
