// HTML for the messages the application sends.
//
// Email is not the web. Outlook on Windows renders with the Word engine, and
// many clients strip <style> blocks entirely, so everything here is built the
// way it was built twenty years ago: tables for layout, inline styles only,
// no flexbox, no grid, no external stylesheet, no web fonts.
//
// Every message also carries a plain-text version. It is what a text-only
// client shows, what a screen reader reads most reliably, and its absence is
// one of the things spam filters count against a sender.

export interface Mail {
  subject: string;
  text: string;
  html: string;
}

const BRAND = '#1b64c4';
const ALERT = '#a4302c';
const INK = '#1f2933';
const MUTED = '#6b7682';
const BORDER = '#e3e7eb';

// Anything that came from a user or from the database is escaped before it
// reaches the markup. An item titled 'Wallet <script>' would otherwise end up
// as live markup inside somebody's mail client.
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface LayoutOptions {
  title: string;
  // Warnings are not announcements: the accent colour says so before a word
  // is read. The wording still carries the message on its own, for anyone
  // who cannot see the difference.
  accent?: string;
  intro: string;
  // Rendered as a bulletproof table button rather than a styled <a>, because
  // Outlook ignores padding on inline elements and the button collapses.
  action?: { label: string; url: string };
  // Shown under the button: the same URL as text, for clients that strip
  // links or for anyone who prefers to copy it.
  fallbackUrl?: string;
  body?: string[];
  footnote?: string;
}

function layout(options: LayoutOptions): string {
  const paragraphs = (options.body ?? [])
    .map(
      (line) =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:${INK};">${line}</p>`,
    )
    .join('');

  const accent = options.accent ?? BRAND;

  const button = options.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px;">
         <tr>
           <td align="center" bgcolor="${accent}" style="border-radius:6px;">
             <a href="${escapeHtml(options.action.url)}"
                style="display:inline-block;padding:12px 28px;font-family:Helvetica,Arial,sans-serif;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:6px;">
               ${escapeHtml(options.action.label)}
             </a>
           </td>
         </tr>
       </table>`
    : '';

  const fallback = options.fallbackUrl
    ? `<p style="margin:0 0 16px;font-size:13px;line-height:20px;color:${MUTED};">
         If the button does not work, copy this address into your browser:<br />
         <span style="color:${BRAND};word-break:break-all;">${escapeHtml(options.fallbackUrl)}</span>
       </p>`
    : '';

  const footnote = options.footnote
    ? `<p style="margin:0;font-size:13px;line-height:20px;color:${MUTED};">${options.footnote}</p>`
    : '';

  // The outer table is the background; the inner one is the 600px card. 600
  // is the width that has survived every generation of mail client.
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(options.title)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f6f8;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6f8;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid ${BORDER};border-radius:8px;font-family:Helvetica,Arial,sans-serif;">
            <tr>
              <td style="padding:20px 32px;border-bottom:1px solid ${BORDER};">
                <span style="font-size:16px;font-weight:bold;color:${accent};">UPPA</span>
                <span style="font-size:16px;color:${INK};"> Lost &amp; Found</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px 8px;">
                <h1 style="margin:0 0 12px;font-size:20px;line-height:28px;color:${INK};">${escapeHtml(options.title)}</h1>
                <p style="margin:0 0 20px;font-size:15px;line-height:24px;color:${INK};">${options.intro}</p>
                ${button}
                ${fallback}
                ${paragraphs}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px 24px;border-top:1px solid ${BORDER};">
                ${footnote}
                <p style="margin:8px 0 0;font-size:12px;line-height:18px;color:${MUTED};">
                  Université de Pau et des Pays de l'Adour · This message was sent automatically, please do not reply.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function verificationMail(link: string): Mail {
  return {
    subject: 'Activate your UPPA Lost & Found account',
    text:
      `Welcome to UPPA Lost & Found.\n\n` +
      `Activate your account by opening this link:\n${link}\n\n` +
      `The link can only be used once.\n\n` +
      `Ignore this message if you did not create an account.`,
    html: layout({
      title: 'Activate your account',
      intro:
        'Welcome to UPPA Lost &amp; Found. One click and your account is ready.',
      action: { label: 'Activate my account', url: link },
      fallbackUrl: link,
      body: ['This link can only be used once.'],
      footnote:
        'If you did not create an account, you can ignore this message.',
    }),
  };
}

export function claimApprovedMail(
  itemTitle: string,
  finderEmail: string,
): Mail {
  const safeTitle = escapeHtml(itemTitle);
  const safeEmail = escapeHtml(finderEmail);

  return {
    subject: `Your claim on "${itemTitle}" has been approved`,
    text:
      `Good news: your claim on "${itemTitle}" has been approved.\n\n` +
      `Contact the person who found it to arrange the handover:\n` +
      `${finderEmail}\n\n` +
      `Please get in touch within a few days.`,
    html: layout({
      title: 'Your claim has been approved',
      intro: `The item <strong>${safeTitle}</strong> is yours. Contact the person who found it to arrange the handover.`,
      action: { label: `Write to ${safeEmail}`, url: `mailto:${finderEmail}` },
      body: [
        `Their address: <strong style="color:${BRAND};">${safeEmail}</strong>`,
        'Please get in touch within a few days.',
      ],
      footnote: 'The item has been marked as handed over.',
    }),
  };
}

export function foundReportApprovedMail(
  itemTitle: string,
  ownerEmail: string,
): Mail {
  const safeTitle = escapeHtml(itemTitle);
  const safeEmail = escapeHtml(ownerEmail);

  return {
    subject: `Your report that "${itemTitle}" was found has been approved`,
    text:
      `Your report that "${itemTitle}" was found has been approved.\n\n` +
      `Contact the person who reported it lost to arrange its return:\n` +
      `${ownerEmail}\n\n` +
      `The item is no longer listed publicly.`,
    html: layout({
      title: 'Your found-item report has been approved',
      intro: `Your report about <strong>${safeTitle}</strong> has been approved. Contact the person who reported it lost to arrange its return.`,
      action: { label: `Write to ${safeEmail}`, url: `mailto:${ownerEmail}` },
      body: [
        `Their address: <strong style="color:${BRAND};">${safeEmail}</strong>`,
      ],
      footnote: 'The item has been removed from the public list.',
    }),
  };
}

export function warningMail(reason: string): Mail {
  const safeReason = escapeHtml(reason);

  return {
    subject: 'A warning about your UPPA Lost & Found account',
    text:
      `A member of the team has issued a warning about your account.\n\n` +
      `Reason given:\n${reason}\n\n` +
      `Claims and declarations that are not genuine make the service ` +
      `unusable for people who really have lost something. Repeated abuse ` +
      `may lead to your account being closed.\n\n` +
      `If you believe this is a mistake, reply to the team through the ` +
      `usual university channels.`,
    html: layout({
      accent: ALERT,
      title: 'A warning about your account',
      intro:
        'A member of the team has issued a warning about your use of UPPA Lost &amp; Found.',
      body: [
        `<strong>Reason given:</strong> ${safeReason}`,
        'Claims and declarations that are not genuine make the service unusable for people who really have lost something.',
        'Repeated abuse may lead to your account being closed.',
      ],
      footnote:
        'If you believe this is a mistake, contact the team through the usual university channels.',
    }),
  };
}
