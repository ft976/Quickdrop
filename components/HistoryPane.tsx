'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Clock, Copy, Pause, Play } from 'lucide-react';
import {
  DURATION_LABELS,
  DropHistoryItem,
  formatDurationClock,
  formatFileSize,
  formatRemainingTime,
  pruneExpiredHistory,
} from '@/lib/drop-logic';
import {
  HISTORY_STORAGE_KEY,
  clearDropHistory,
  parseDropHistory,
  pauseDropSession,
  resumeDropSession,
  sweepExpiredDrops,
} from '@/lib/drop-service';

function subscribeHistory(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener('quickdrop-history-change', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('quickdrop-history-change', callback);
  };
}

function getHistorySnapshot(): string {
  return window.localStorage.getItem(HISTORY_STORAGE_KEY) || '[]';
}

function getServerHistorySnapshot(): string {
  return '[]';
}

export function HistoryPane() {
  const rawHistory = useSyncExternalStore(
    subscribeHistory,
    getHistorySnapshot,
    getServerHistorySnapshot,
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const items = useMemo<DropHistoryItem[]>(() => {
    const parsed = parseDropHistory(rawHistory);
    return pruneExpiredHistory(parsed, nowMs);
  }, [rawHistory, nowMs]);

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const needsSweep = items.some(
      (item) =>
        (!item.isPaused && !item.dataDeleted && item.expiresAtMs <= nowMs) ||
        item.historyExpiresAtMs <= nowMs,
    );
    if (needsSweep) {
      void sweepExpiredDrops();
    }
  }, [items, nowMs]);

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleTogglePause = async (item: DropHistoryItem) => {
    setError(null);
    setBusyCode(item.code);
    try {
      if (item.isPaused) {
        await resumeDropSession(item.code);
      } else {
        await pauseDropSession(item.code);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update session state.',
      );
    } finally {
      setBusyCode(null);
    }
  };

  const handleClear = () => {
    setError(null);
    clearDropHistory();
  };

  const activeCount = items.filter(
    (item) => !item.dataDeleted && !item.isPaused && item.expiresAtMs > nowMs,
  ).length;
  const pausedCount = items.filter(
    (item) => !item.dataDeleted && item.isPaused && item.historyExpiresAtMs > nowMs,
  ).length;

  return (
    <section aria-labelledby="history-heading" className="flex flex-col">
      <div className="flex items-baseline justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1
            id="history-heading"
            className="text-xl font-semibold tracking-tight text-[#111827]"
          >
            History
          </h1>
          <span
            data-testid="history-count"
            className="text-sm text-[#6B7280] tabular-nums"
          >
            {items.length} dropped
            {items.length > 0 ? ` · ${activeCount} active` : ''}
            {pausedCount > 0 ? ` · ${pausedCount} paused` : ''}
          </span>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="text-sm font-medium text-[#6B7280] underline decoration-neutral-300 underline-offset-4 hover:text-[#111827] whitespace-nowrap shrink-0"
          >
            Clear
          </button>
        )}
      </div>

      <p className="mt-2 text-xs text-[#6B7280]">
        History auto-deletes after 2 days. Files and text delete when their timer expires.
      </p>

      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-[#B91C1C]">
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <div className="mt-8 flex flex-col items-start border-t border-neutral-200/80 pt-8">
          <div className="flex items-center gap-2.5 text-sm text-[#6B7280]">
            <Clock className="h-4 w-4 text-neutral-400" aria-hidden="true" />
            <span>No messages or files dropped yet.</span>
          </div>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#111827] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1F2937] whitespace-nowrap shrink-0"
          >
            <span>Send something</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-neutral-200/80 border-t border-neutral-200/80">
          {items.map((item) => {
            const remaining = formatRemainingTime(item.expiresAtMs, nowMs);
            const isExpired = item.dataDeleted || (!item.isPaused && remaining.expired);
            const isCopied = copiedCode === item.code;
            const isBusy = busyCode === item.code;
            const canTogglePause = Boolean(item.manageToken) && !isExpired;

            const kindLabel =
              item.kind === 'both'
                ? `Text + File · ${formatFileSize(item.fileSize)}`
                : item.kind === 'text'
                  ? 'Text'
                  : `File · ${formatFileSize(item.fileSize)}`;

            return (
              <li
                key={item.code}
                data-testid={`history-item-${item.code}`}
                className="-mx-3 flex flex-wrap items-center justify-between gap-4 rounded-xl px-3 py-4 transition-colors hover:bg-[#F8FAFC]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="font-mono text-xl font-semibold tracking-[0.14em] text-[#111827] tabular-nums">
                      {item.code}
                    </span>
                    <span
                      className={`text-xs font-medium tabular-nums ${
                        isExpired
                          ? 'text-[#B91C1C]'
                          : item.isPaused
                            ? 'text-[#B45309]'
                            : 'text-[#0F766E]'
                      }`}
                    >
                      {isExpired
                        ? 'Expired · Data deleted'
                        : item.isPaused
                          ? `Paused · ${formatDurationClock(item.pausedRemainingMs)} left`
                          : `Expires in ${remaining.label}`}
                    </span>
                  </div>

                  <p className="mt-1 truncate text-sm text-[#6B7280]">
                    <span>{kindLabel}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{DURATION_LABELS[item.durationMinutes]}</span>
                    {item.label ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-[#111827]">{item.label}</span>
                      </>
                    ) : null}
                  </p>
                </div>

                {!isExpired && (
                  <div className="flex items-center gap-4 shrink-0">
                    {canTogglePause && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleTogglePause(item)}
                        aria-label={
                          item.isPaused
                            ? `Resume session ${item.code}`
                            : `Pause session ${item.code}`
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-[#6B7280] hover:bg-neutral-100 hover:text-[#111827] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {item.isPaused ? (
                          <>
                            <Play className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                            <span className="text-[#0F766E]">
                              {isBusy ? 'Resuming...' : 'Resume'}
                            </span>
                          </>
                        ) : (
                          <>
                            <Pause className="h-4 w-4" aria-hidden="true" />
                            <span>{isBusy ? 'Pausing...' : 'Pause'}</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopy(item.code)}
                      aria-label={`Copy code ${item.code}`}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-[#6B7280] hover:bg-neutral-100 hover:text-[#111827] whitespace-nowrap shrink-0"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                          <span className="text-[#0F766E]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    {!item.isPaused && (
                      <Link
                        href={`/receiver?code=${item.code}`}
                        aria-label={`Open ${item.code} in Receiver`}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-[#111827] hover:bg-neutral-100 whitespace-nowrap shrink-0"
                      >
                        <span>Open</span>
                        <ArrowRight className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
