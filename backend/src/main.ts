import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // The prefix and the validation pipe live in app.setup.ts so that the
  // end-to-end tests boot an application configured exactly like this one.
  configureApp(app);

  app.enableShutdownHooks();
  const config = app.get(ConfigService);
  await app.listen(Number(config.get('PORT', 3000)));
}
void bootstrap();
