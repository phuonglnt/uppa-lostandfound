import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  // One shared connection pool for the whole application lifetime.
  // Building a transporter per message would open a new socket every time.
  private readonly transporter: Transporter = createTransport({
    host: process.env.SMTP_HOST ?? 'mail',
    port: Number(process.env.SMTP_PORT ?? 1025),
    // Mailpit accepts plain SMTP with no credentials. A real provider
    // would require secure: true and authentication.
    secure: false,
    connectionTimeout: 5000,
  });

  async sendVerification(email: string, token: string): Promise<void> {
    const base = process.env.PUBLIC_URL ?? 'http://localhost:5173';
    const link = `${base}/verify?token=${token}`;

    await this.transporter.sendMail({
      from: 'UPPA Lost & Found <no-reply@univ-pau.fr>',
      to: email,
      subject: 'Activate your UPPA Lost & Found account',
      text:
        `Welcome to UPPA Lost & Found.\n\n` +
        `Activate your account by opening this link:\n${link}\n\n` +
        `Ignore this message if you did not create an account.`,
    });

    this.logger.log(`Verification email sent to ${email}`);
  }
}