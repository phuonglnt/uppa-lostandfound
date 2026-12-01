import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';

// Resolved once at module load so the value is shared by the transporter
// options below, which need it twice.
const SMTP_PORT = Number(process.env.SMTP_PORT ?? 1025);

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  // One shared connection pool for the whole application lifetime.
  // Building a transporter per message would open a new socket every time.
  private readonly transporter: Transporter = createTransport({
    host: process.env.SMTP_HOST ?? 'mail',
    port: SMTP_PORT,
    // Port 465 speaks TLS from the very first byte. Port 587 (and Mailpit's
    // 1025) start in plain text; nodemailer upgrades 587 through STARTTLS on
    // its own, so the flag only has to describe the implicit-TLS case.
    secure: SMTP_PORT === 465,
    // Credentials are optional on purpose. Mailpit accepts anonymous SMTP in
    // development, while a real provider (Gmail, SendGrid, the UPPA relay)
    // requires a login. Passing undefined makes nodemailer skip the AUTH
    // exchange entirely, so the same code serves both without a branch.
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
      : undefined,
    connectionTimeout: 5000,
  });

  async sendVerification(email: string, token: string): Promise<void> {
    const base = process.env.PUBLIC_URL ?? 'http://localhost:5173';
    const link = `${base}/verify?token=${token}`;

    await this.transporter.sendMail({
      // Most providers rewrite or reject a From address that does not belong
      // to the authenticated account, so this has to stay configurable.
      from:
        process.env.MAIL_FROM ?? 'UPPA Lost & Found <no-reply@univ-pau.fr>',
      to: email,
      subject: 'Activate your UPPA Lost & Found account',
      text:
        `Welcome to UPPA Lost & Found.\n\n` +
        `Activate your account by opening this link:\n${link}\n\n` +
        `Ignore this message if you did not create an account.`,
    });

    this.logger.log(`Verification email sent to ${email}`);
  }

  // Sent once the admin approves a claim (US 8). This is the only moment the
  // two students learn about each other: until the decision is made, neither
  // the finder's nor the claimants' addresses are exposed anywhere.
  async sendClaimApproved(
    claimantEmail: string,
    itemTitle: string,
    finderEmail: string,
  ): Promise<void> {
    await this.transporter.sendMail({
      from:
        process.env.MAIL_FROM ?? 'UPPA Lost & Found <no-reply@univ-pau.fr>',
      to: claimantEmail,
      subject: `Your claim on "${itemTitle}" has been approved`,
      text:
        `Good news: your claim on "${itemTitle}" has been approved.\n\n` +
        `Contact the person who found it to arrange the handover:\n` +
        `${finderEmail}\n\n` +
        `Please get in touch within a few days.`,
    });

    this.logger.log(`Claim approval email sent to ${claimantEmail}`);
  }
}
