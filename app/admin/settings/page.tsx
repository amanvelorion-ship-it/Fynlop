import AdminPageHeader from "../../../components/admin/AdminPageHeader";
import AdminShell from "../../../components/admin/AdminShell";
import SettingsForm from "../../../components/admin/SettingsForm";
import { requireAdmin } from "../../../lib/auth";
import { getStoreSettings } from "../../../lib/dynamodb";

export default async function AdminSettingsPage() {
  await requireAdmin();
  const settings = await getStoreSettings();

  const testSecretConfigured = Boolean(process.env.DODO_PAYMENTS_API_KEY && process.env.DODO_PAYMENTS_WEBHOOK_KEY && process.env.DODO_PRODUCT_ID);
  const liveSecretConfigured = Boolean(process.env.DODO_LIVE_API_KEY && process.env.DODO_LIVE_WEBHOOK_KEY && process.env.DODO_LIVE_PRODUCT_ID);
  return (
    <AdminShell>
      <AdminPageHeader eyebrow="CONFIGURATION" title="Settings" description="Manage your storefront identity and payment behavior." />
      <SettingsForm
        settings={settings}
        testSecretConfigured={testSecretConfigured}
        liveSecretConfigured={liveSecretConfigured}
      />
    </AdminShell>
  );
}
