"use client";

import { FormEvent, useState } from "react";

interface SubmitResult {
  message: string;
  leadId: string;
  status: "ASSIGNED" | "PENDING";
  pendingReason?: string | null;
  assignedProviders?: { providerNumber: number; name: string; isMandatory: boolean }[];
}

export default function RequestServicePage() {
  const [customerName, setCustomerName] = useState("");
  const [mobile, setMobile] = useState("");
  const [city, setCity] = useState("");
  const [serviceCode, setServiceCode] = useState("");
  const [description, setDescription] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<SubmitResult | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setResult(null);

    if (!serviceCode) {
      setFieldErrors({ serviceCode: ["Please select a service before submitting."] });
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          mobile,
          city,
          serviceCode,
          description,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.details) {
          setFieldErrors(data.details);
        }
        setError(data.error ?? "Failed to submit enquiry.");
        return;
      }

      setResult(data);
      setCustomerName("");
      setMobile("");
      setCity("");
      setServiceCode("");
      setDescription("");
    } catch {
      setError("Network error while submitting enquiry. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Request a Service</h1>
        <p className="mt-1 text-sm text-slate-600">
          Submit your requirement and we will automatically route it to 3 verified providers.
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {result && (
          <div
            className={`mt-4 rounded-lg border p-4 text-sm ${
              result.status === "ASSIGNED"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <p className="font-semibold">{result.message}</p>
            <p className="mt-1 text-xs opacity-80">Lead ID: {result.leadId}</p>
            {result.assignedProviders && result.assignedProviders.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-xs">
                {result.assignedProviders.map((p) => (
                  <li key={p.providerNumber}>
                    {p.name} {p.isMandatory ? "(Mandatory)" : "(Rotating)"}
                  </li>
                ))}
              </ul>
            )}
            {result.pendingReason && (
              <p className="mt-2 text-xs font-medium">Reason: {result.pendingReason}</p>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="customerName" className="block text-sm font-medium text-slate-700">
              Customer Name
            </label>
            <input
              id="customerName"
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
            {fieldErrors.customerName && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.customerName[0]}</p>
            )}
          </div>

          <div>
            <label htmlFor="mobile" className="block text-sm font-medium text-slate-700">
              Mobile Number (10 digits)
            </label>
            <input
              id="mobile"
              type="tel"
              required
              maxLength={10}
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, ""))}
              placeholder="9999999999"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
            {fieldErrors.mobile && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.mobile[0]}</p>
            )}
          </div>

          <div>
            <label htmlFor="city" className="block text-sm font-medium text-slate-700">
              City
            </label>
            <input
              id="city"
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Bengaluru"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
            {fieldErrors.city && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.city[0]}</p>
            )}
          </div>

          <div>
            <label htmlFor="serviceCode" className="block text-sm font-medium text-slate-700">
              Service Type
            </label>
            <select
              id="serviceCode"
              value={serviceCode}
              onChange={(e) => setServiceCode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            >
              <option value="">-- Select a Service --</option>
              <option value="SERVICE_1">Service 1 (Home Plumbing & Water Systems)</option>
              <option value="SERVICE_2">Service 2 (Electrical & Power Backup)</option>
              <option value="SERVICE_3">Service 3 (AC, HVAC & Appliance Maintenance)</option>
            </select>
            {fieldErrors.serviceCode && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.serviceCode[0]}</p>
            )}
          </div>

          <div>
            <label htmlFor="description" className="block text-sm font-medium text-slate-700">
              Description of the Requirement
            </label>
            <textarea
              id="description"
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your service requirement..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
            {fieldErrors.description && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.description[0]}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? "Submitting & Distributing..." : "Submit Enquiry"}
          </button>
        </form>
      </div>
    </div>
  );
}
