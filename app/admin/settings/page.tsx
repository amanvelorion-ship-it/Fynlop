import AdminPageHeader from "../../../components/admin/AdminPageHeader";
import AdminShell from "../../../components/admin/AdminShell";
import { requireAdmin } from "../../../lib/auth";
import { dodoEnvironment } from "../../../lib/payments";

export default async function AdminSettingsPage() {
  await requireAdmin();
  const paymentEnvironment = dodoEnvironment();
  const isLive = paymentEnvironment === "live_mode";
  return (
    <AdminShell>
      <AdminPageHeader eyebrow="CHECKOUT" title="Payments" description="Payment mode is selected by this deployment’s environment settings." />
      <section className="admin-setting-panel">
        <div className="admin-payment-heading">
          <h2>Dodo Payments</h2>
          <span className={`admin-payment-mode ${isLive ? "is-live" : "is-test"}`}>
            {isLive ? "Live environment" : "Test environment"}
          </span>
        </div>
        <p className="admin-muted">
          This deployment uses Dodo Payments {isLive ? "live" : "test"} mode. Set DODO_PAYMENTS_ENVIRONMENT to “live” or “test” in the deployment settings; configure the matching API key and webhook secret there. Credentials are never shown in the admin panel. Product catalog entries are synchronized automatically when a customer starts checkout.
        </p>
      </section>
    </AdminShell>
  );
}
