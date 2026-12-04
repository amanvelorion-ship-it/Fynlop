import "server-only";

import { SendEmailCommand } from "@aws-sdk/client-ses";
import {
  purchaseFailureEmailTemplate,
  purchaseSuccessEmailTemplate,
  welcomeEmailTemplate,
  type PurchaseEmailItem,
} from "./email-templates";
import { requiredEnvironmentVariable, ses } from "./aws-config";
import type { Order } from "../types";

async function sendEmail(
  recipient: string,
  template: { subject: string; html: string; text: string },
): Promise<void> {
  await ses.send(new SendEmailCommand({
    Source: requiredEnvironmentVariable("AWS_SES_FROM_EMAIL"),
    Destination: { ToAddresses: [recipient] },
    Message: {
      Subject: { Data: template.subject, Charset: "UTF-8" },
      Body: {
        Text: { Data: template.text, Charset: "UTF-8" },
        Html: { Data: template.html, Charset: "UTF-8" },
      },
    },
  }));
}

function purchaseItems(orders: Order[]): PurchaseEmailItem[] {
  return orders.map((order) => ({
    title: order.product_title || order.product_id,
    amount: order.amount,
    purchasedAt: order.created_at,
  }));
}

export async function sendWelcomeEmail(recipient: string): Promise<void> {
  const supportEmail = requiredEnvironmentVariable("AWS_SES_FROM_EMAIL");
  await sendEmail(recipient, welcomeEmailTemplate(supportEmail));
}

export async function sendPurchaseSuccessEmail(
  recipient: string,
  orders: Order[],
): Promise<void> {
  const supportEmail = requiredEnvironmentVariable("AWS_SES_FROM_EMAIL");
  await sendEmail(recipient, purchaseSuccessEmailTemplate(purchaseItems(orders), supportEmail));
}

export async function sendPurchaseFailureEmail(
  recipient: string,
  orders: Order[],
  reason: string,
): Promise<void> {
  const supportEmail = requiredEnvironmentVariable("AWS_SES_FROM_EMAIL");
  await sendEmail(recipient, purchaseFailureEmailTemplate(purchaseItems(orders), reason, supportEmail));
}
