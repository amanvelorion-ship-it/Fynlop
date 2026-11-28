import AdminPageHeader from "../../../components/admin/AdminPageHeader";
import AdminShell from "../../../components/admin/AdminShell";
import SettingsForm from "../../../components/admin/SettingsForm";
import { requireAdmin } from "../../../lib/auth";
import { getStoreSettings } from "../../../lib/dynamodb";

export default async function AdminSettingsPage() {
  await requireAdmin();
  const settings = await getStoreSettings();

  const testProductId = settings.dodo_product_id || process.env.DODO_PRODUCT_ID || "";
  const liveProductId = settings.dodo_live_product_id || process.env.DODO_LIVE_PRODUCT_ID || "";
  const testWebhookKey = process.env.DODO_PAYMENTS_WEBHOOK_KEY || process.env.DODO_PAYMENTS_SIGNING_SECRET;
  const liveWebhookKey = process.env.DODO_LIVE_WEBHOOK_KEY || process.env.DODO_LIVE_SIGNING_SECRET;
  const testSecretConfigured = Boolean(
    process.env.DODO_PAYMENTS_API_KEY &&
    testWebhookKey &&
    testProductId &&
    process.env.NEXT_PUBLIC_APP_URL,
  );
  const liveSecretConfigured = Boolean(
    process.env.DODO_LIVE_API_KEY &&
    liveWebhookKey &&
    liveProductId &&
    process.env.NEXT_PUBLIC_APP_URL,
  );
  return (
    <AdminShell>
      <AdminPageHeader eyebrow="CHECKOUT" title="Payments" description="Choose the payment environment used for new customer checkouts." />
      <SettingsForm
        settings={{
          ...settings,
          dodo_product_id: testProductId,
          dodo_live_product_id: liveProductId,
        }}
        testSecretConfigured={testSecretConfigured}
        liveSecretConfigured={liveSecretConfigured}
      />
    </AdminShell>
  );
}
