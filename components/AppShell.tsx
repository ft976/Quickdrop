'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowDownToLine } from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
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
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen flex flex-col bg-[#F4F5F7]">
          <header className="sticky top-0 z-20 border-b border-neutral-200/80 bg-white/90 backdrop-blur-md">
            <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
              <Link
                href="/"
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#111827] sm:gap-2.5"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#111827] text-white shadow-xs">
                  <ArrowDownToLine
                    className="h-4 w-4 text-[#2DD4BF]"
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                </span>
                <span className="text-[17px] font-semibold tracking-tight text-[#111827]">
                  QuickDrop
                </span>
              </Link>

              <nav
                aria-label="Primary navigation"
                className="flex items-center gap-4 sm:gap-8"
              >
                {NAV_ITEMS.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={`inline-flex h-16 items-center border-b-2 text-sm font-medium whitespace-nowrap shrink-0 ${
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

          <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
            <div className="rounded-2xl border border-neutral-200/85 bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.03),0_10px_28px_-12px_rgba(17,24,39,0.07)] sm:p-8">
              <motion.div
                key={pathname}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                {children}
              </motion.div>
            </div>
          </main>
        </div>
      </MotionConfig>
    </ErrorBoundary>
  );
}
