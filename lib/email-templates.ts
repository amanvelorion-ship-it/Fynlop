import "server-only";

type EmailTemplate = { subject: string; html: string; text: string };
export type PurchaseEmailItem = { title: string; amount: number; purchasedAt: string };

const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://www.fynlop.com").replace(/\/$/, "");
const palette = {
  background: "#08070d",
  card: "#171321",
  gold: "#ffd21a",
  purple: "#6d00ff",
  text: "#f5f5f7",
  muted: "#a9a5b5",
  border: "rgba(168,85,247,0.28)",
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function emailShell(content: string, supportEmail: string): string {
  const email = escapeHtml(supportEmail);
  const mailto = escapeHtml(`mailto:${supportEmail}?subject=Unsubscribe`);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark" />
    <title>FYNLOP — Stories Beyond Reality</title>
    <style>
      @media only screen and (max-width: 600px) {
        .email-outer { padding: 18px 10px !important; }
        .email-card { padding: 28px 20px !important; }
        .email-heading { font-size: 30px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:${palette.background};color:${palette.text};font-family:Inter,Arial,sans-serif;">
    <div class="email-outer" style="width:100%;padding:36px 16px;background:${palette.background};">
      <div class="email-card" style="max-width:560px;margin:0 auto;padding:40px;background:${palette.card};border:1px solid ${palette.border};">
        <div style="padding:0 0 28px;text-align:center;">
          <a href="${appUrl}" style="display:inline-block;text-decoration:none;">
            <img src="${appUrl}/fynlop-logo.png" alt="FYNLOP" width="145" style="display:block;width:145px;max-width:100%;height:auto;border:0;" />
          </a>
          <p style="margin:12px 0 0;color:${palette.gold};font-family:Inter,Arial,sans-serif;font-size:10px;font-weight:700;letter-spacing:2px;">STORIES BEYOND REALITY</p>
        </div>
        ${content}
        <div style="margin:30px 0 16px;border-top:1px solid ${palette.border};"></div>
        <p style="margin:0;color:${palette.muted};font-family:Inter,Arial,sans-serif;font-size:11px;line-height:1.7;text-align:center;">
          FYNLOP · Stories Beyond Reality<br />
          You received this transactional email because of activity on your FYNLOP account.
          To unsubscribe from optional updates or contact us, email
          <a href="${mailto}" style="color:${palette.gold};text-decoration:underline;">${email}</a>.
        </p>
      </div>
    </div>
  </body>
</html>`;
}

function formatAmount(amountCents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amountCents / 100);
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Purchase date unavailable"
    : new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric" }).format(date);
}

function purchaseRows(items: PurchaseEmailItem[]): string {
  return items.map((item) => `
    <tr>
      <td style="padding:14px 0;border-bottom:1px solid ${palette.border};color:${palette.text};font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.5;">
        <strong style="display:block;color:${palette.text};font-size:15px;">${escapeHtml(item.title)}</strong>
        <span style="display:block;margin-top:4px;color:${palette.muted};font-size:12px;">${escapeHtml(formatDate(item.purchasedAt))}</span>
      </td>
      <td style="padding:14px 0;border-bottom:1px solid ${palette.border};color:${palette.gold};font-family:Inter,Arial,sans-serif;font-size:14px;font-weight:700;text-align:right;white-space:nowrap;">
        ${escapeHtml(formatAmount(item.amount))}
      </td>
    </tr>`).join("");
}

function purchaseDetails(items: PurchaseEmailItem[]): string {
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;margin:24px 0;border-collapse:collapse;">
    <tbody>${purchaseRows(items)}
      <tr>
        <td style="padding:16px 0 0;color:${palette.muted};font-family:Inter,Arial,sans-serif;font-size:12px;font-weight:700;">TOTAL</td>
        <td style="padding:16px 0 0;color:${palette.gold};font-family:Inter,Arial,sans-serif;font-size:16px;font-weight:800;text-align:right;">${escapeHtml(formatAmount(total))}</td>
      </tr>
    </tbody>
  </table>`;
}

function actionButton(label: string, href: string): string {
  return `<div style="margin:26px 0;text-align:center;">
    <a href="${href}" style="display:inline-block;padding:14px 24px;border:1px solid ${palette.gold};background:${palette.gold};color:${palette.background};font-family:Inter,Arial,sans-serif;font-size:12px;font-weight:800;letter-spacing:.04em;text-decoration:none;">${label}</a>
  </div>`;
}

export function welcomeEmailTemplate(supportEmail: string): EmailTemplate {
  const subject = "Welcome to FYNLOP!";
  const text = "Welcome to FYNLOP! Discover original comics and books, read in your browser, and keep every purchase in My Library. Start exploring at " + appUrl + "/shop";
  const content = `
    <h1 class="email-heading" style="margin:0;color:${palette.text};font-family:'Bebas Neue',Impact,Arial,sans-serif;font-size:38px;font-weight:400;line-height:1.1;">Welcome to FYNLOP!</h1>
    <p style="margin:14px 0 0;color:${palette.muted};font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.7;">Your next favorite world is waiting. Explore independent stories, meet new creators, and keep the books you love close at hand.</p>
    <div style="margin:24px 0;padding:18px;border:1px solid ${palette.border};background:${palette.background};">
      <p style="margin:0 0 12px;color:${palette.gold};font-family:Inter,Arial,sans-serif;font-size:11px;font-weight:800;letter-spacing:1px;">YOUR NEXT CHAPTER</p>
      <p style="margin:8px 0;color:${palette.text};font-family:Inter,Arial,sans-serif;font-size:13px;line-height:1.6;">01 &nbsp; Browse original comics and books.</p>
      <p style="margin:8px 0;color:${palette.text};font-family:Inter,Arial,sans-serif;font-size:13px;line-height:1.6;">02 &nbsp; Read online or download your editions.</p>
      <p style="margin:8px 0 0;color:${palette.text};font-family:Inter,Arial,sans-serif;font-size:13px;line-height:1.6;">03 &nbsp; Find every purchase in My Library.</p>
    </div>
    ${actionButton("EXPLORE THE SHOP", `${appUrl}/shop`)}
    <p style="margin:0;color:${palette.muted};font-family:Inter,Arial,sans-serif;font-size:12px;line-height:1.6;text-align:center;">Thanks for joining us. We’re glad you’re here.</p>`;
  return { subject, html: emailShell(content, supportEmail), text };
}

export function purchaseSuccessEmailTemplate(
  items: PurchaseEmailItem[],
  supportEmail: string,
): EmailTemplate {
  const subject = "Your purchase was successful! 🎉";
  const textItems = items.map((item) => `${item.title} — ${formatAmount(item.amount)} — ${formatDate(item.purchasedAt)}`).join("\n");
  const text = `Your purchase was successful!\n\n${textItems}\n\nOpen My Library: ${appUrl}/my-library`;
  const content = `
    <p style="margin:0 0 8px;color:${palette.gold};font-family:Inter,Arial,sans-serif;font-size:10px;font-weight:800;letter-spacing:1.5px;">PURCHASE CONFIRMED</p>
    <h1 class="email-heading" style="margin:0;color:${palette.text};font-family:'Bebas Neue',Impact,Arial,sans-serif;font-size:36px;font-weight:400;line-height:1.1;">Your stories are ready.</h1>
    <p style="margin:12px 0 0;color:${palette.muted};font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.7;">Thanks for your purchase. Your books are now available in My Library to read online or download.</p>
    ${purchaseDetails(items)}
    ${actionButton("OPEN MY LIBRARY", `${appUrl}/my-library`)}
    <p style="margin:0;color:${palette.muted};font-family:Inter,Arial,sans-serif;font-size:12px;line-height:1.6;text-align:center;">Keep your downloaded copies somewhere safe so you can enjoy them anytime.</p>`;
  return { subject, html: emailShell(content, supportEmail), text };
}

export function purchaseFailureEmailTemplate(
  items: PurchaseEmailItem[],
  reason: string,
  supportEmail: string,
): EmailTemplate {
  const subject = "Your purchase failed ❌";
  const textItems = items.map((item) => `${item.title} — ${formatAmount(item.amount)} — ${formatDate(item.purchasedAt)}`).join("\n");
  const text = `We couldn't complete your purchase.\n\n${textItems}\n\nReason: ${reason}\n\nTry again at ${appUrl}/shop`;
  const content = `
    <p style="margin:0 0 8px;color:${palette.gold};font-family:Inter,Arial,sans-serif;font-size:10px;font-weight:800;letter-spacing:1.5px;">PAYMENT NOT COMPLETED</p>
    <h1 class="email-heading" style="margin:0;color:${palette.text};font-family:'Bebas Neue',Impact,Arial,sans-serif;font-size:36px;font-weight:400;line-height:1.1;">Your purchase didn’t go through.</h1>
    <p style="margin:12px 0 0;color:${palette.muted};font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.7;">No worries—your library hasn’t been charged for these books. You can check the details below and try again.</p>
    ${purchaseDetails(items)}
    <div style="margin:18px 0;padding:16px;border-left:3px solid ${palette.gold};background:${palette.background};">
      <p style="margin:0 0 5px;color:${palette.gold};font-family:Inter,Arial,sans-serif;font-size:10px;font-weight:800;letter-spacing:1px;">REASON</p>
      <p style="margin:0;color:${palette.text};font-family:Inter,Arial,sans-serif;font-size:13px;line-height:1.6;">${escapeHtml(reason)}</p>
    </div>
    ${actionButton("RETURN TO THE SHOP", `${appUrl}/shop`)}
    <p style="margin:0;color:${palette.muted};font-family:Inter,Arial,sans-serif;font-size:12px;line-height:1.6;text-align:center;">If you need help, contact us using the email address below.</p>`;
  return { subject, html: emailShell(content, supportEmail), text };
}
