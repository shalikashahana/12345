"use client";

import { useCallback, useEffect, useState } from "react";

interface LeadItem {
  assignmentId: string;
  leadId: string;
  isMandatory: boolean;
  customerName: string;
  mobile: string;
  city: string;
  serviceCode: string;
  serviceName: string;
  description: string;
  receivedAt: string;
  notificationStatus: string;
}

interface ProviderDashboardItem {
  id: number;
  providerNumber: number;
  name: string;
  email: string;
  isActive: boolean;
  subscriptionStatus: string;
  monthlyQuota: number;
  usedQuota: number;
  remainingQuota: number;
  quotaMonth: string;
  servicesOffered: { code: string; name: string }[];
  totalLeadsReceived: number;
  pagination: {
    page: number;
    pageSize: number;
    totalMatched: number;
    totalPages: number;
  };
  leads: LeadItem[];
}

export default function DashboardPage() {
  const [providers, setProviders] = useState<ProviderDashboardItem[]>([]);
  const [search, setSearch] = useState("");
  const [serviceCode, setServiceCode] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        search,
        serviceCode,
        page: String(page),
        pageSize: "5",
      });
      const res = await fetch(`/api/dashboard?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error("Failed to fetch dashboard");
      }
      const data = await res.json();
      setProviders(data.providers ?? []);
      setLastUpdated(data.timestamp);
      setError(null);
    } catch {
      setError("Unable to refresh dashboard data.");
    } finally {
      setLoading(false);
    }
  }, [search, serviceCode, page]);

  useEffect(() => {
    fetchDashboard();
    const interval = setInterval(fetchDashboard, 3000);
    return () => clearInterval(interval);
  }, [fetchDashboard]);

  const maxTotalPages = providers.reduce(
    (max, p) => Math.max(max, p.pagination.totalPages),
    1
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Provider Dashboard (All 8 Providers)
          </h1>
          <p className="text-xs text-slate-500">
            Auto-updates every 3 seconds without refresh
            {lastUpdated
              ? ` • Last synced: ${new Date(lastUpdated).toLocaleTimeString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })} IST`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, mobile, city..."
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
          />
          <select
            value={serviceCode}
            onChange={(e) => {
              setServiceCode(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
          >
            <option value="ALL">All Services</option>
            <option value="SERVICE_1">Service 1</option>
            <option value="SERVICE_2">Service 2</option>
            <option value="SERVICE_3">Service 3</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading provider dashboards...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {providers.map((provider) => (
            <section
              key={provider.id}
              className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">{provider.name}</h2>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        provider.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {provider.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Services: {provider.servicesOffered.map((s) => s.name).join(", ")}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
                    <div className="text-slate-500">Quota</div>
                    <div className="font-bold text-slate-900">{provider.monthlyQuota}</div>
                  </div>
                  <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
                    <div className="text-slate-500">Received</div>
                    <div className="font-bold text-slate-900">
                      {provider.totalLeadsReceived}
                    </div>
                  </div>
                  <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
                    <div className="text-slate-500">Remaining</div>
                    <div
                      className={`font-bold ${
                        provider.remainingQuota === 0 ? "text-red-600" : "text-emerald-700"
                      }`}
                    >
                      {provider.remainingQuota}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex-1">
                {provider.leads.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    No leads match the current filter.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {provider.leads.map((lead) => (
                      <div
                        key={lead.assignmentId}
                        className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {lead.customerName} • {lead.mobile}
                          </span>
                          <span className="rounded bg-slate-200 px-2 py-0.5 font-medium text-slate-800">
                            {lead.serviceName}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-600">
                          City: {lead.city} •{" "}
                          {new Date(lead.receivedAt).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                          })}{" "}
                          IST
                        </p>
                        <p className="mt-1 text-slate-700">{lead.description}</p>
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                          <span>{lead.isMandatory ? "Mandatory" : "Rotating"}</span>
                          <span>•</span>
                          <span>Email: {lead.notificationStatus}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm">
        <span className="text-slate-600">
          Page {page} of {maxTotalPages}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-md border border-slate-300 px-3 py-1 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page >= maxTotalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-slate-300 px-3 py-1 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
