import { MailService } from '../../src/mail/mail.service';

export interface SentVerification {
  email: string;
  token: string;
}

export interface SentApproval {
  claimantEmail: string;
  itemTitle: string;
  finderEmail: string;
}

export interface SentFoundReportApproval {
  reporterEmail: string;
  itemTitle: string;
  ownerEmail: string;
}

export interface SentWarning {
  email: string;
  reason: string;
}

// Stands in for MailService during the tests. Without it every register()
// would wait for the SMTP connection to time out, and the suite could not
// check what was sent. Recording the calls turns "an email went out" into
// something a test can assert, and it is only possible because AuthService
// depends on the class rather than on nodemailer directly.
export class MailStub {
  readonly verifications: SentVerification[] = [];
  readonly approvals: SentApproval[] = [];
  readonly foundReportApprovals: SentFoundReportApproval[] = [];
  readonly warnings: SentWarning[] = [];

  sendVerification(email: string, token: string): Promise<void> {
    this.verifications.push({ email, token });
    return Promise.resolve();
  }

  sendClaimApproved(
    claimantEmail: string,
    itemTitle: string,
    finderEmail: string,
  ): Promise<void> {
    this.approvals.push({ claimantEmail, itemTitle, finderEmail });
    return Promise.resolve();
  }

  sendFoundReportApproved(
    reporterEmail: string,
    itemTitle: string,
    ownerEmail: string,
  ): Promise<void> {
    this.foundReportApprovals.push({ reporterEmail, itemTitle, ownerEmail });
    return Promise.resolve();
  }

  sendWarning(email: string, reason: string): Promise<void> {
    this.warnings.push({ email, reason });
    return Promise.resolve();
  }

  reset(): void {
    this.verifications.length = 0;
    this.approvals.length = 0;
    this.foundReportApprovals.length = 0;
    this.warnings.length = 0;
  }

  // The last verification token sent to an address, which is how a test walks
  // through activation without reading the database.
  tokenFor(email: string): string {
    const sent = this.verifications.filter((v) => v.email === email).at(-1);
    if (!sent) {
      throw new Error(`No verification email was sent to ${email}`);
    }
    return sent.token;
  }
}

// Narrow the stub to the part of MailService the application actually calls,
// so a new method on the real service makes the compiler point here.
export type MailLike = Pick<
  MailService,
  | 'sendVerification'
  | 'sendClaimApproved'
  | 'sendFoundReportApproved'
  | 'sendWarning'
>;
