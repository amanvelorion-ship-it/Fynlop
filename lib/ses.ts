import "server-only";

import { SendEmailCommand } from "@aws-sdk/client-ses";
import { requiredEnvironmentVariable, ses } from "./aws-config";

function escapeHtml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function sendOrderConfirmation(
  recipient: string,
  productTitles: string[],
): Promise<void> {
  const items = productTitles.map((title) => `- ${title}`).join("\n");
  const htmlItems = productTitles.map((title) =>
    `<div style="padding:8px 0;border-bottom:1px solid rgba(240,237,230,0.06);color:#f0ede6;font-size:15px;font-family:sans-serif;"><span style="color:#c9a84c;margin-right:10px;">▸</span>${escapeHtml(title)}</div>`,
  ).join("");
  await ses.send(
    new SendEmailCommand({
      Source: requiredEnvironmentVariable("AWS_SES_FROM_EMAIL"),
      Destination: { ToAddresses: [recipient] },
      Message: {
        Subject: { Data: "Your order is ready — FYNLOP", Charset: "UTF-8" },
        Body: {
          Text: {
            Data: `Your FYNLOP purchase is ready.\n\nYou purchased:\n${items}\n\nOpen your library at: https://fynlop.com/my-library\n\nFYNLOP — Stories Beyond Reality`,
            Charset: "UTF-8",
          },
          Html: {
            Data: `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:40px 16px;background-color:#0a0a0a;color:#f0ede6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
    <div style="max-width:560px;margin:0 auto;padding:40px;background-color:#141414;">
      <div style="text-align:center;padding-bottom:32px;">
        <img src="https://res.cloudinary.com/fkvleidf/image/upload/f_auto/q_auto/fynlop-logo.png" alt="FYNLOP" width="140" height="auto" style="display:inline-block;width:140px;height:auto;" />
      </div>
      <h1 style="margin:0;color:#f0ede6;font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:400;">Your library just got better.</h1>
      <p style="margin:4px 0 0;color:#6b6762;font-size:14px;">Here's what's waiting for you.</p>
      <div style="margin:24px 0;border-top:1px solid rgba(201,168,76,0.2);"></div>
      ${htmlItems}
      <div style="margin:24px 0;border-top:1px solid rgba(201,168,76,0.2);"></div>
      <div style="text-align:center;">
        <a href="https://fynlop.com/my-library" style="display:inline-block;padding:12px 28px;background-color:#c9a84c;color:#0a0a0a;font-weight:700;font-size:14px;text-decoration:none;letter-spacing:1px;">Open My Library →</a>
        <p style="margin:16px 0 0;color:#6b6762;font-size:12px;">Read in browser or download your edition from My Library.</p>
      </div>
      <div style="margin:32px 0 16px;border-top:1px solid rgba(201,168,76,0.2);"></div>
      <p style="margin:0;color:#6b6762;font-size:12px;">© 2025 FYNLOP · Stories Beyond Reality</p>
      <p style="margin:8px 0 0;color:#6b6762;font-size:11px;">You received this email because you have an account at fynlop.com</p>
    </div>
  </body>
</html>`,
            Charset: "UTF-8",
          },
        },
      },
    }),
  );
}
