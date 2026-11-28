'use client';

import React, { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  canPreviewMimeType,
  formatFileSize,
  formatRemainingTime,
  isValidSecretCode,
  normalizeSecretCode,
} from '@/lib/drop-logic';
import {
  DropNotFoundError,
  ReceivedDropResult,
  fetchDropByCode,
  purgeExpiredDrop,
} from '@/lib/drop-service';

export function ReceivePane() {
  const [codeInput, setCodeInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [received, setReceived] = useState<ReceivedDropResult | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedFileText, setCopiedFileText] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!received) return;
    const intervalId = setInterval(() => setNowMs(Date.now()), 1000);
    const delayMs = Math.max(0, received.expiresAtMs - Date.now() + 1200);
    const purgeTimer = setTimeout(() => {
      void purgeExpiredDrop(received.code, received.chunkCount);
      setReceived(null);
      setCodeInput('');
      setError('This code expired and its data was deleted.');
    }, delayMs);

    return () => {
      clearInterval(intervalId);
      clearTimeout(purgeTimer);
    };
  }, [received]);

  // Revoke blob objectUrl on cleanup if it was created from firestore_chunks
  useEffect(() => {
    const url = received?.downloadUrl;
    return () => {
      if (url && url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    };
  }, [received]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalized = normalizeSecretCode(codeInput);
    if (!isValidSecretCode(normalized)) {
      setError('Enter the 6-digit secret code.');
      return;
    }

    setIsLoading(true);
    try {
      const result = await fetchDropByCode(normalized);
      setNowMs(Date.now());
      setReceived(result);
    } catch (err) {
      if (err instanceof DropNotFoundError) {
        setError(err.message);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to retrieve item. Please try again.',
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyValue = async (
    value: string,
    target: 'text' | 'fileText',
  ) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      if (target === 'text') {
        setCopiedText(true);
        setTimeout(() => setCopiedText(false), 1800);
      } else {
        setCopiedFileText(true);
        setTimeout(() => setCopiedFileText(false), 1800);
      }
    } catch {
      setError('Could not copy automatically. Select the text manually.');
    }
  };

  const handleClear = () => {
    setReceived(null);
    setCodeInput('');
    setError(null);
    setCopiedText(false);
    setCopiedFileText(false);
  };

  if (received) {
    const remaining = formatRemainingTime(received.expiresAtMs, nowMs);
    const hasText = Boolean(received.textContent);
    const hasFile = Boolean(received.fileName && received.downloadUrl);
    const previewKind = hasFile
      ? canPreviewMimeType(received.mimeType, received.fileName)
      : 'none';
    const isBlobDownload = received.downloadUrl.startsWith('blob:');

    const summaryLabel =
      received.kind === 'both'
        ? `Text + ${received.fileName} · ${formatFileSize(received.fileSize)}`
        : received.kind === 'text'
          ? 'Text'
          : `${received.fileName} · ${formatFileSize(received.fileSize)}`;

    return (
      <section aria-labelledby="receive-heading" className="flex flex-col">
        <div className="flex items-baseline justify-between gap-4">
          <h1
            id="receive-heading"
            className="text-xl font-semibold tracking-tight text-[#111827]"
          >
            Receiver
          </h1>
          <button
            type="button"
            onClick={handleClear}
            className="text-sm font-medium text-[#6B7280] underline decoration-neutral-300 underline-offset-4 hover:text-[#111827] whitespace-nowrap shrink-0"
          >
            Enter another code
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-[#6B7280] tabular-nums">
          <span className="font-mono text-[#111827]">{received.code}</span>
          <span aria-hidden="true">·</span>
          <span>{summaryLabel}</span>
          <span aria-hidden="true">·</span>
          <span className={remaining.expired ? 'text-[#B91C1C]' : 'text-[#0F766E]'}>
            {remaining.expired ? 'Expired' : `Expires in ${remaining.label}`}
          </span>
        </div>

        {hasText && (
          <div className="mt-5">
            <pre
              data-testid="received-text"
              className="max-h-72 overflow-auto whitespace-pre-wrap break-words border-y border-neutral-200 py-4 font-sans text-[15px] leading-relaxed text-[#111827]"
            >
              {received.textContent}
            </pre>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => handleCopyValue(received.textContent, 'text')}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#111827] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1F2937] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111827] whitespace-nowrap shrink-0"
              >
                {copiedText ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>Copy text</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {hasFile && (
          <div
            className={`flex flex-col gap-5 ${
              hasText ? 'mt-7 border-t border-neutral-200 pt-6' : 'mt-5'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#111827]">
                  {received.fileName}
                </p>
                <p className="mt-0.5 text-xs text-[#6B7280] tabular-nums">
                  {formatFileSize(received.fileSize)} · Original quality
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <a
                  href={received.downloadUrl}
                  download={received.fileName}
                  {...(!isBlobDownload
                    ? { target: '_blank', rel: 'noopener noreferrer' }
                    : {})}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#111827] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1F2937] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111827] whitespace-nowrap shrink-0"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download file</span>
                </a>

                {received.previewText && (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyValue(received.previewText || '', 'fileText')
                    }
                    className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#6B7280] underline decoration-neutral-300 underline-offset-4 hover:text-[#111827] whitespace-nowrap shrink-0"
                  >
                    {copiedFileText
                      ? 'Copied'
                      : hasText
                        ? 'Copy file text'
                        : 'Copy text'}
                  </button>
                )}
              </div>
            </div>

            {previewKind === 'image' && (
              <div className="border-t border-neutral-200 pt-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={received.downloadUrl}
                  alt={received.fileName}
                  referrerPolicy="no-referrer"
                  className="max-h-72 w-auto object-contain"
                />
              </div>
            )}

            {previewKind === 'pdf' && (
              <div className="border-t border-neutral-200 pt-4">
                <iframe
                  src={received.downloadUrl}
                  title={received.fileName}
                  className="h-72 w-full border-0 bg-neutral-100"
                />
              </div>
            )}

            {previewKind === 'text' && received.previewText && (
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words border-t border-neutral-200 pt-4 font-mono text-xs leading-relaxed text-[#111827]">
                {received.previewText}
              </pre>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <section aria-labelledby="receive-heading" className="flex flex-col">
      <h1
        id="receive-heading"
        className="text-xl font-semibold tracking-tight text-[#111827]"
      >
        Receiver
      </h1>

      <form onSubmit={handleSubmit} className="mt-6 flex flex-col">
        <label htmlFor="secret-code-input" className="text-sm text-[#6B7280]">
          Enter 6-digit code
        </label>

        <input
          id="secret-code-input"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={codeInput}
          onChange={(e) => {
            setCodeInput(normalizeSecretCode(e.target.value));
            if (error) setError(null);
          }}
          placeholder="6 digits"
          className="mt-3 w-full border-0 border-b border-neutral-300 bg-transparent pb-2 font-mono text-4xl font-medium tracking-[0.28em] text-[#111827] placeholder:font-sans placeholder:text-2xl placeholder:font-normal placeholder:tracking-normal placeholder:text-neutral-300 tabular-nums focus:border-[#111827] focus:outline-none"
        />

        {error && (
          <p role="alert" className="mt-4 text-sm text-[#B91C1C]">
            {error}
          </p>
        )}

        <div className="mt-7">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#111827] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111827] whitespace-nowrap shrink-0"
          >
            {isLoading ? 'Checking...' : 'Access'}
          </button>
        </div>
      </form>
    </section>
  );
}
