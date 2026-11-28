"use client";

import { useActionState, useState } from "react";
import { saveAdminSettings, type AdminActionState } from "../../app/admin/actions";
import type { AdminSettings } from "../../types";

export default function SettingsForm({ settings, testSecretConfigured, liveSecretConfigured }: { settings: AdminSettings; testSecretConfigured: boolean; liveSecretConfigured: boolean }) {
  const [state, action, pending] = useActionState<AdminActionState, FormData>(saveAdminSettings, {});
  const [mode, setMode] = useState(settings.payment_mode);
  const configured = mode === "live" ? liveSecretConfigured : testSecretConfigured;
  return <form action={action} className="admin-setting-panel">
    <h2>Payment processing</h2>
    <p className="admin-muted">Create one USD Pay What You Want product in each Dodo environment and enter its ID below. Catalog prices are applied to checkout; purchases grant permanent library access. API keys and webhook signing secrets remain in environment variables.</p>
    <div className="admin-settings-grid">
      <label>Checkout environment<select className="admin-select" name="payment_mode" value={mode} onChange={(event) => setMode(event.target.value === "live" ? "live" : "test")}><option value="test">Test</option><option value="live">Live</option></select></label>
      <label className="wide">Test Dodo product ID<input className="admin-input" name="dodo_product_id" defaultValue={settings.dodo_product_id} maxLength={128} autoComplete="off" /></label>
      <label className="wide">Live Dodo product ID<input className="admin-input" name="dodo_live_product_id" defaultValue={settings.dodo_live_product_id} maxLength={128} autoComplete="off" /></label>
      <label>Selected environment configuration<input className="admin-input" value={configured ? "Ready" : "Missing required credentials, app URL, or product ID"} readOnly /></label>
    </div>
    {state.error && <p className="admin-error" role="alert">{state.error}</p>}{state.success && <p className="admin-message" role="status">{state.success}</p>}
    <div className="admin-modal-footer"><button className="admin-button admin-button-primary" disabled={pending}>{pending ? "Saving…" : "Save payment settings"}</button></div>
  </form>;
}
