import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { runMigrations } from './database/migrate';

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  if (process.env.RUN_MIGRATIONS !== 'false' && process.env.DATABASE_URL) {
    const applied = await runMigrations(process.env.DATABASE_URL);
    logger.log(`Migrations applied: ${applied.length}`);
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);

  await app.listen(process.env.PORT ?? 3000);
  logger.log(`Application running on ${await app.getUrl()}`);
}
void bootstrap();
