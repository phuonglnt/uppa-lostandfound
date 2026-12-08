import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import {
  claimApprovedMail,
  foundReportApprovedMail,
  verificationMail,
  warningMail,
} from './templates';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;

  // One shared connection pool for the whole application lifetime.
  // Building a transporter per message would open a new socket every time.
  constructor(private readonly config: ConfigService) {
    const port = Number(config.get('SMTP_PORT', 1025));
    this.transporter = createTransport({
      host: config.get('SMTP_HOST', 'mail'),
      port,
      // Port 465 speaks TLS from the very first byte. Port 587 (and Mailpit's
      // 1025) start in plain text; nodemailer upgrades 587 through STARTTLS on
      // its own, so the flag only has to describe the implicit-TLS case.
      secure: port === 465,
      // Credentials are optional on purpose. Mailpit accepts anonymous SMTP in
      // development, while a real provider (Gmail, SendGrid, the UPPA relay)
      // requires a login. Passing undefined makes nodemailer skip the AUTH
      // exchange entirely, so the same code serves both without a branch.
      auth: config.get<string>('SMTP_USER')
        ? {
            user: config.getOrThrow<string>('SMTP_USER'),
            pass: config.get<string>('SMTP_PASSWORD'),
          }
        : undefined,
      connectionTimeout: 5000,
    });
  }

  // Most providers rewrite or reject a From address that does not belong to
  // the authenticated account, so this stays configurable.
  private get from(): string {
    return this.config.get(
      'MAIL_FROM',
      'UPPA Lost & Found <no-reply@univ-pau.fr>',
    );
  }

  async sendVerification(email: string, token: string): Promise<void> {
    const base = this.config.get('PUBLIC_URL', 'http://localhost:5173');
    const link = `${base}/verify?token=${token}`;

    // Both parts go out together as one multipart message: the client picks
    // the HTML, and a text-only reader still gets a usable message.
    await this.transporter.sendMail({
      from: this.from,
      to: email,
      ...verificationMail(link),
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
      from: this.from,
      to: claimantEmail,
      ...claimApprovedMail(itemTitle, finderEmail),
    });

    this.logger.log(`Claim approval email sent to ${claimantEmail}`);
  }

  async sendFoundReportApproved(
    reporterEmail: string,
    itemTitle: string,
    ownerEmail: string,
  ): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: reporterEmail,
      ...foundReportApprovedMail(itemTitle, ownerEmail),
    });

    this.logger.log(`Found report approval email sent to ${reporterEmail}`);
  }

  // Sent when an administrator warns somebody about how they are using the
  // service. Unlike the other two, this one is a human decision rather than a
  // consequence of a state change, which is why the reason is passed in.
  async sendWarning(email: string, reason: string): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: email,
      ...warningMail(reason),
    });

    this.logger.warn(`Warning email sent to ${email}`);
  }
}
