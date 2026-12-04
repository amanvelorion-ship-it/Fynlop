import AdminPageHeader from "../../../components/admin/AdminPageHeader";
import AdminShell from "../../../components/admin/AdminShell";
import { requireAdmin } from "../../../lib/auth";

export default async function AdminSettingsPage() {
  await requireAdmin();
  return (
    <AdminShell>
      <AdminPageHeader eyebrow="CHECKOUT" title="Payments" description="Live-only payment processing; credentials are managed in deployment settings." />
      <section className="admin-setting-panel">
        <h2>Dodo Payments</h2>
        <p className="admin-muted">
          Checkout uses Dodo Payments live mode. API credentials and webhook secrets are managed in Vercel and are never shown in the admin panel. Product catalog entries are synchronized automatically when a customer starts checkout.
        </p>
      </section>
    </AdminShell>
  );
}
