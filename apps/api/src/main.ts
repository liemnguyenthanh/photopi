import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { loadAppConfig } from '@photopi/config';
import { AppModule } from './app.module';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';

async function bootstrap(): Promise<void> {
  const config = loadAppConfig();
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
    { rawBody: true },
  );

  app.setGlobalPrefix('api/v1');

  const allowedOrigin = process.env.APP_URL ?? 'http://localhost:3000';
  app.enableCors({
    origin: [allowedOrigin, 'http://localhost:3000'],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new ApiExceptionFilter());

  await app.listen(config.apiPort, '0.0.0.0');
  console.log(
    `PhotoPI API listening on http://localhost:${config.apiPort}/api/v1`,
  );
}

void bootstrap();
