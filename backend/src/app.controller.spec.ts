import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';

// A unit test: the controller and its service, no database and no HTTP layer.
// It runs in milliseconds, which is why the CI pipeline can run it before the
// slower end-to-end suite and fail fast.
describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('returns the greeting from the service', () => {
      expect(appController.getHello()).toBe('Hello Phuong!');
    });
  });
});
