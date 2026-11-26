"use client";

import { useActionState, useState } from "react";
import { saveAdminSettings, type AdminActionState } from "../../app/admin/actions";
import type { AdminSettings } from "../../types";

export default function SettingsForm({ settings, testSecretConfigured, liveSecretConfigured }: { settings: AdminSettings; testSecretConfigured: boolean; liveSecretConfigured: boolean }) {
  const [state, action, pending] = useActionState<AdminActionState, FormData>(saveAdminSettings, {});
  const [mode, setMode] = useState(settings.payment_mode);
  const configured = mode === "live" ? liveSecretConfigured : testSecretConfigured;
  return <form action={action} className="admin-setting-panel">
    <h2>Store identity</h2>
    <div className="admin-settings-grid">
      <label>Site name<input className="admin-input" name="site_name" defaultValue={settings.site_name} required maxLength={80} /></label>
      <label>Tagline<input className="admin-input" name="tagline" defaultValue={settings.tagline} required maxLength={160} /></label>
      <label className="wide">Support email<input className="admin-input" name="support_email" type="email" defaultValue={settings.support_email} required /></label>
      <label>Payment provider<input className="admin-input" value="Dodo Payments" readOnly /></label>
      <label>Dodo configuration<input className="admin-input" value={configured ? "Ready on server" : "Missing server values"} readOnly /></label>
      <label>Payment mode<select className="admin-select" name="payment_mode" value={mode} onChange={(event) => setMode(event.target.value as "test" | "live")}><option value="test">Test mode</option><option value="live">Live mode</option></select></label>
      <label className="admin-switch-row"><input type="checkbox" name="maintenance_mode" defaultChecked={settings.maintenance_mode} /> Maintenance mode</label>
    </div>
    <p className="admin-muted">API keys, product IDs, and webhook secrets must be configured in server environment variables. They are never saved in the database.</p>
    {state.error && <p className="admin-error" role="alert">{state.error}</p>}{state.success && <p className="admin-message" role="status">{state.success}</p>}
    <div className="admin-modal-footer"><button className="admin-button admin-button-primary" disabled={pending}>{pending ? "Saving…" : "Save settings"}</button></div>
  </form>;
}
