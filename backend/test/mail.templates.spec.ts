import { foundReportApprovedMail } from '../src/mail/templates';

describe('foundReportApprovedMail', () => {
  it('emails the lost-item owner contact and escapes item titles in HTML', () => {
    const ownerEmail = 'owner@univ-pau.fr';
    const mail = foundReportApprovedMail('Wallet <script>', ownerEmail);

    expect(mail.text).toContain(ownerEmail);
    expect(mail.text).toContain('person who reported it lost');
    expect(mail.html).toContain('Wallet &lt;script&gt;');
    expect(mail.html).not.toContain('Wallet <script>');
    expect(mail.html).toContain(`mailto:${ownerEmail}`);
  });
});
