'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Check,
  Clipboard,
  Copy,
  Download,
  File as FileIcon,
  FileText,
  Image as ImageIcon,
} from 'lucide-react';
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

function FileKindIcon({ mimeType, fileName }: { mimeType: string; fileName: string }) {
  const kind = canPreviewMimeType(mimeType, fileName);
  if (kind === 'image') {
    return <ImageIcon className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />;
  }
  if (kind === 'pdf' || kind === 'text') {
    return <FileText className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />;
  }
  return <FileIcon className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />;
}

export function ReceivePane() {
  const searchParams = useSearchParams();
  const initialCode = normalizeSecretCode(searchParams.get('code') || '');

  const [codeInput, setCodeInput] = useState(initialCode);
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

  const handlePasteCode = async () => {
    setError(null);
    try {
      const raw = await navigator.clipboard.readText();
      const digits = normalizeSecretCode(raw);
      if (!digits) {
        setError('No digits found in clipboard.');
        return;
      }
      setCodeInput(digits);
    } catch {
      setError('Clipboard access unavailable. Type or paste the code directly.');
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

        <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-[#6B7280] tabular-nums">
          <span className="font-mono font-medium text-[#111827]">{received.code}</span>
          <span aria-hidden="true">·</span>
          <span>{summaryLabel}</span>
          <span aria-hidden="true">·</span>
          <span className={remaining.expired ? 'text-[#B91C1C]' : 'font-medium text-[#0F766E]'}>
            {remaining.expired ? 'Expired' : `Expires in ${remaining.label}`}
          </span>
        </div>

        {hasText && (
          <div className="mt-5">
            <div className="rounded-xl border border-neutral-200/80 bg-[#F8FAFC] p-4">
              <pre
                data-testid="received-text"
                className="max-h-72 overflow-auto whitespace-pre-wrap break-words font-sans text-[15px] leading-relaxed text-[#111827]"
              >
                {received.textContent}
              </pre>
            </div>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => handleCopyValue(received.textContent, 'text')}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#111827] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1F2937] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111827] whitespace-nowrap shrink-0"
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
              hasText ? 'mt-7 border-t border-neutral-200/80 pt-6' : 'mt-5'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200/80 bg-[#F8FAFC] px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white">
                  <FileKindIcon mimeType={received.mimeType} fileName={received.fileName} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#111827]">
                    {received.fileName}
                  </p>
                  <p className="mt-0.5 text-xs text-[#6B7280] tabular-nums">
                    {formatFileSize(received.fileSize)} · Original quality
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <a
                  href={received.downloadUrl}
                  download={received.fileName}
                  {...(!isBlobDownload
                    ? { target: '_blank', rel: 'noopener noreferrer' }
                    : {})}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#111827] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1F2937] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111827] whitespace-nowrap shrink-0"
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
              <div className="overflow-hidden rounded-xl border border-neutral-200/80 bg-[#F8FAFC] p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={received.downloadUrl}
                  alt={received.fileName}
                  referrerPolicy="no-referrer"
                  className="max-h-72 w-auto rounded-lg object-contain"
                />
              </div>
            )}

            {previewKind === 'pdf' && (
              <div className="overflow-hidden rounded-xl border border-neutral-200/80">
                <iframe
                  src={received.downloadUrl}
                  title={received.fileName}
                  className="h-80 w-full border-0 bg-neutral-100"
                />
              </div>
            )}

            {previewKind === 'text' && received.previewText && (
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-neutral-200/80 bg-[#F8FAFC] p-4 font-mono text-xs leading-relaxed text-[#111827]">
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
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1
          id="receive-heading"
          className="text-xl font-semibold tracking-tight text-[#111827]"
        >
          Receiver
        </h1>
        <span className="text-xs text-[#6B7280]">Enter your 6-digit code</span>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 flex flex-col">
        <label htmlFor="secret-code-input" className="text-sm font-medium text-[#374151]">
          Secret code
        </label>

        <div className="mt-2 flex items-center gap-3 rounded-xl border border-neutral-200/90 bg-[#F8FAFC] px-4 py-3 transition-colors focus-within:border-[#111827] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#111827]/5">
          <input
            id="secret-code-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            value={codeInput}
            onChange={(e) => {
              setCodeInput(normalizeSecretCode(e.target.value));
              if (error) setError(null);
            }}
            placeholder="6 digits"
            className="w-full bg-transparent font-mono text-3xl font-medium tracking-[0.28em] text-[#111827] placeholder:font-sans placeholder:text-xl placeholder:font-normal placeholder:tracking-normal placeholder:text-neutral-400 tabular-nums focus:outline-none sm:text-4xl"
          />

          <button
            type="button"
            onClick={handlePasteCode}
            aria-label="Paste code from clipboard"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-[#374151] hover:bg-neutral-50 whitespace-nowrap shrink-0"
          >
            <Clipboard className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
            <span>Paste</span>
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-4 text-sm font-medium text-[#B91C1C]">
            {error}
          </p>
        )}

        <div className="mt-6">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#111827] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111827] whitespace-nowrap shrink-0"
          >
            {isLoading ? 'Checking...' : 'Access'}
          </button>
        </div>
      </form>
    </section>
  );
}
