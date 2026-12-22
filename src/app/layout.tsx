import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Prowider — Lead Generation & Automatic Distribution",
  description: "Automated lead generation, fair distribution, and real-time provider dashboard",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <Link href="/" className="text-lg font-bold tracking-tight text-slate-900">
              Prowider
            </Link>
            <nav className="flex flex-wrap items-center gap-2 sm:gap-4 text-sm font-medium">
              <Link
                href="/request-service"
                className="rounded-md px-3 py-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              >
                Request Service
              </Link>
              <Link
                href="/dashboard"
                className="rounded-md px-3 py-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              >
                Provider Dashboard
              </Link>
              <Link
                href="/test-tools"
                className="rounded-md bg-slate-900 px-3 py-1.5 text-white hover:bg-slate-800"
              >
                Test Tools
              </Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
