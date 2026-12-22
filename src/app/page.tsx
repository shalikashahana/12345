import Link from "next/link";

export default function HomePage() {
  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
          Prowider — Lead Generation & Automatic Distribution
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
          Submit customer service enquiries, automatically distribute leads to 3 eligible
          providers with transactional locking and persistent rotation, monitor live provider
          dashboards, and test payment webhooks and concurrency.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Link
            href="/request-service"
            className="rounded-lg border border-slate-200 p-4 transition hover:border-slate-400 hover:bg-slate-50"
          >
            <h2 className="font-semibold text-slate-900">1. Customer Enquiry</h2>
            <p className="mt-1 text-sm text-slate-600">
              Public form at <code className="text-xs">/request-service</code> with duplicate
              protection.
            </p>
          </Link>
          <Link
            href="/dashboard"
            className="rounded-lg border border-slate-200 p-4 transition hover:border-slate-400 hover:bg-slate-50"
          >
            <h2 className="font-semibold text-slate-900">2. Provider Dashboard</h2>
            <p className="mt-1 text-sm text-slate-600">
              All 8 providers with live 3-second polling, search, filter, and pagination.
            </p>
          </Link>
          <Link
            href="/test-tools"
            className="rounded-lg border border-slate-200 p-4 transition hover:border-slate-400 hover:bg-slate-50"
          >
            <h2 className="font-semibold text-slate-900">3. Testing Panel</h2>
            <p className="mt-1 text-sm text-slate-600">
              Password-protected concurrency, webhook, quota, and retry tools.
            </p>
          </Link>
        </div>
      </section>
    </div>
  );
}
