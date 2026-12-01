import { Module } from '@nestjs/common';
import { MailService } from './mail.service';

@Module({
  providers: [MailService],
  // A provider is private to its module unless it is exported.
  // Without this line AuthModule cannot inject MailService.
  exports: [MailService],
})
export class MailModule {}