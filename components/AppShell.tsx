'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { sweepExpiredDrops } from '@/lib/drop-service';

const NAV_ITEMS = [
  { href: '/', label: 'Sender' },
  { href: '/receiver', label: 'Receiver' },
  { href: '/history', label: 'History' },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  useEffect(() => {
    void sweepExpiredDrops();
    const id = setInterval(() => {
      void sweepExpiredDrops();
    }, 15_000);
    return () => clearInterval(id);
  }, []);

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col">
        <header className="mx-auto w-full max-w-2xl px-6 pt-8 pb-6">
          <div className="flex items-center justify-between gap-8 border-b border-neutral-200 pb-5">
            <Link
              href="/"
              className="text-lg font-semibold tracking-tight text-[#111827] whitespace-nowrap shrink-0"
            >
              QuickDrop
            </Link>

            <nav
              aria-label="Primary navigation"
              className="flex items-center gap-6 sm:gap-8"
            >
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`pb-0.5 text-sm font-medium border-b-2 whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#111827] text-[#111827]'
                        : 'border-transparent text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </header>

        <main className="mx-auto w-full max-w-2xl flex-1 px-6 pt-6 pb-16">
          {children}
        </main>
      </div>
    </ErrorBoundary>
  );
}
