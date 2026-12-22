"use client";

import { FormEvent, useCallback, useState } from "react";

interface ProviderQuota {
  id: number;
  providerNumber: number;
  name: string;
  isActive: boolean;
  subscriptionStatus: string;
  monthlyQuota: number;
  usedQuota: number;
  remainingQuota: number;
  totalAssignments: number;
}

interface PendingLead {
  id: string;
  customerName: string;
  mobile: string;
  serviceName: string;
  pendingReason: string | null;
  createdAt: string;
}

interface FailedNotification {
  id: string;
  leadId: string;
  customerName: string;
  providerName: string;
  recipientEmail: string;
  attempts: number;
  lastError: string | null;
}

interface TestToolsState {
  providers: ProviderQuota[];
  pendingLeads: PendingLead[];
  failedNotifications: FailedNotification[];
}

export default function TestToolsPage() {
  const [password, setPassword] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [state, setState] = useState<TestToolsState | null>(null);
  const [busy, setBusy] = useState(false);
  const [outputLog, setOutputLog] = useState<string>("Ready.");

  const [simService, setSimService] = useState<"MIXED" | "SERVICE_1" | "SERVICE_2" | "SERVICE_3">(
    "MIXED"
  );
  const [simNotifFail, setSimNotifFail] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState(1);

  const loadState = useCallback(
    async (pwd: string) => {
      const res = await fetch("/api/test-tools/state", {
        headers: { "x-admin-password": pwd },
        cache: "no-store",
      });
      if (res.status === 401) {
        setUnlocked(false);
        setAuthError("Invalid admin password.");
        return false;
      }
      if (!res.ok) {
        setAuthError("Failed to load test tools state.");
        return false;
      }
      const data = await res.json();
      setState(data);
      setUnlocked(true);
      setAuthError(null);
      return true;
    },
    []
  );

  async function handleUnlock(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await loadState(password);
    setBusy(false);
  }

  async function runAction(label: string, url: string, body?: unknown) {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      setOutputLog(`${label} (HTTP ${res.status}):\n${JSON.stringify(data, null, 2)}`);
      await loadState(password);
    } catch (err) {
      setOutputLog(`${label} failed: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setBusy(false);
    }
  }

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Protected Test Tools</h1>
        <p className="mt-1 text-sm text-slate-600">
          Enter the admin password to access concurrency, webhook, and recovery controls.
        </p>
        {authError && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-sm text-red-700">
            {authError}
          </div>
        )}
        <form onSubmit={handleUnlock} className="mt-4 space-y-3">
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Admin Password"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? "Verifying..." : "Unlock Test Tools"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Testing & Recovery Panel</h1>
          <p className="text-xs text-slate-500">
            Every action is verified server-side against ADMIN_PASSWORD.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadState(password)}
          disabled={busy}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh State
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Lead Simulation */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <h2 className="font-bold text-slate-900">1. Simultaneous Lead Generation</h2>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <select
              value={simService}
              onChange={(e) => setSimService(e.target.value as typeof simService)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
            >
              <option value="MIXED">Mixed Services (1, 2, 3)</option>
              <option value="SERVICE_1">Service 1 Only</option>
              <option value="SERVICE_2">Service 2 Only</option>
              <option value="SERVICE_3">Service 3 Only</option>
            </select>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={simNotifFail}
                onChange={(e) => setSimNotifFail(e.target.checked)}
              />
              Simulate Notification Failure
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {[1, 10, 20].map((count) => (
              <button
                key={count}
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(`Generate ${count} Lead(s)`, "/api/test-tools/simulate-leads", {
                    count,
                    serviceCode: simService,
                    simulateNotificationFailure: simNotifFail,
                  })
                }
                className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Generate {count} {count === 1 ? "Lead" : "Leads Simultaneously"}
              </button>
            ))}
          </div>
        </section>

        {/* Subscription & Webhook Simulation */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <h2 className="font-bold text-slate-900">2. Subscription & Payment Webhook Simulation</h2>
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor="providerSelect" className="text-slate-700">
              Provider:
            </label>
            <select
              id="providerSelect"
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  Provider {n}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction("Create Pending Subscription", "/api/subscribe", {
                  providerNumber: selectedProvider,
                })
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Create Pending Payment
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction("Simulate Payment Success", "/api/test-tools/webhook", {
                  providerNumber: selectedProvider,
                  mode: "success",
                })
              }
              className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Simulate Success
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction("Simulate Payment Failed", "/api/test-tools/webhook", {
                  providerNumber: selectedProvider,
                  mode: "failed",
                })
              }
              className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Simulate Failed
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction("Trigger Duplicate Webhook", "/api/test-tools/webhook", {
                  providerNumber: selectedProvider,
                  mode: "duplicate",
                })
              }
              className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
            >
              Trigger Duplicate Event
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction("Test Invalid Signature", "/api/test-tools/webhook", {
                  providerNumber: selectedProvider,
                  mode: "invalid_signature",
                })
              }
              className="rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white hover:bg-red-800"
            >
              Test Invalid Signature
            </button>
          </div>
        </section>
      </div>

      {/* Provider Quotas & Active Toggle */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-bold text-slate-900">3. Provider Quotas & Status</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4">Provider</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">Used / Monthly</th>
                <th className="py-2 pr-4">Remaining</th>
                <th className="py-2 pr-4">Total Assigned</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {state?.providers.map((p) => (
                <tr key={p.id} className="border-b border-slate-100">
                  <td className="py-2 pr-4 font-semibold text-slate-900">{p.name}</td>
                  <td className="py-2 pr-4">
                    <span
                      className={`rounded-full px-2 py-0.5 font-medium ${
                        p.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {p.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="py-2 pr-4">
                    {p.usedQuota} / {p.monthlyQuota}
                  </td>
                  <td className="py-2 pr-4 font-semibold">{p.remainingQuota}</td>
                  <td className="py-2 pr-4">{p.totalAssignments}</td>
                  <td className="py-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          `${p.isActive ? "Deactivate" : "Activate"} ${p.name}`,
                          "/api/test-tools/toggle-provider",
                          { providerNumber: p.providerNumber, isActive: !p.isActive }
                        )
                      }
                      className="rounded border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50"
                    >
                      {p.isActive ? "Deactivate" : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pending Allocations & Failed Notifications */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">
              4. Pending Lead Allocations ({state?.pendingLeads.length ?? 0})
            </h2>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction("Retry Pending Allocations", "/api/test-tools/retry-allocations")
              }
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Retry Pending Allocations
            </button>
          </div>
          <div className="mt-3 max-h-48 space-y-2 overflow-y-auto text-xs">
            {state?.pendingLeads.length === 0 ? (
              <p className="text-slate-400">No pending leads.</p>
            ) : (
              state?.pendingLeads.map((l) => (
                <div key={l.id} className="rounded border border-amber-200 bg-amber-50 p-2">
                  <div className="font-semibold">
                    {l.customerName} ({l.mobile}) — {l.serviceName}
                  </div>
                  <div className="text-amber-900">{l.pendingReason}</div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">
              5. Failed Notifications ({state?.failedNotifications.length ?? 0})
            </h2>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction("Retry Failed Notifications", "/api/test-tools/retry-notifications")
              }
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Retry Failed Notifications
            </button>
          </div>
          <div className="mt-3 max-h-48 space-y-2 overflow-y-auto text-xs">
            {state?.failedNotifications.length === 0 ? (
              <p className="text-slate-400">No failed notifications.</p>
            ) : (
              state?.failedNotifications.map((n) => (
                <div key={n.id} className="rounded border border-red-200 bg-red-50 p-2">
                  <div className="font-semibold">
                    {n.providerName} ({n.recipientEmail}) — Lead: {n.customerName}
                  </div>
                  <div className="text-red-800">
                    Attempts: {n.attempts} • Error: {n.lastError}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Operation Result Log */}
      <section className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-slate-100">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Last Operation Result
        </h2>
        <pre className="mt-2 max-h-72 overflow-auto text-xs leading-relaxed">{outputLog}</pre>
      </section>
    </div>
  );
}
