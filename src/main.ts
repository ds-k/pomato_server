import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

export function configureApp(app: {
  useGlobalPipes: (...p: any[]) => any;
  enableCors: (o?: any) => any;
}) {
  app.enableCors();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );
}

async function bootstrap() {
  process.env.NODE_ENV = process.env.NODE_ENV || 'development';

  console.log(`Current environment: ${process.env.NODE_ENV}`);

  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(process.env.PORT ?? 3000);
}
if (require.main === module) {
  void bootstrap();
}
