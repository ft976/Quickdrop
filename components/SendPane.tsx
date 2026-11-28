'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Copy,
  File as FileIcon,
  FileText,
  Image as ImageIcon,
  Link2,
  Upload,
  X,
} from 'lucide-react';
import {
  DURATION_LABELS,
  DURATION_OPTIONS,
  DurationMinutes,
  MAX_FILE_SIZE_BYTES,
  MAX_TEXT_LENGTH,
  canPreviewMimeType,
  formatFileSize,
  formatRemainingTime,
  validateCombinedDropInput,
  validateFileInput,
} from '@/lib/drop-logic';
import {
  CreatedDropResult,
  createDrop,
  purgeExpiredDrop,
} from '@/lib/drop-service';
import { buildReceiverShareUrl } from '@/lib/site';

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

export function SendPane() {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState<DurationMinutes>(30);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedDropResult | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [purged, setPurged] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!created) return;
    const intervalId = setInterval(() => setNowMs(Date.now()), 1000);
    const delayMs = Math.max(0, created.expiresAtMs - Date.now() + 1200);
    const purgeTimer = setTimeout(() => {
      void purgeExpiredDrop(created.code, created.chunkCount).then((ok) => {
        if (ok) setPurged(true);
      });
    }, delayMs);

    return () => {
      clearInterval(intervalId);
      clearTimeout(purgeTimer);
    };
  }, [created]);

  const handleFileList = (files: FileList | null) => {
    setError(null);
    if (!files || files.length === 0) return;
    if (files.length > 1) {
      setError('Only one file can be shared per drop.');
      return;
    }
    const selected = files[0];
    const check = validateFileInput({ name: selected.name, size: selected.size });
    if (!check.valid) {
      setError(check.error || 'Invalid file.');
      return;
    }
    setFile(selected);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileList(e.dataTransfer.files);
  };

  const handleCopyEnteredText = async () => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1800);
    } catch {
      setError('Could not copy automatically. Select the text manually.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const check = validateCombinedDropInput(
      text,
      file ? { name: file.name, size: file.size } : null,
    );
    if (!check.valid) {
      setError(check.error || 'Enter text, attach a file, or provide both.');
      return;
    }

    setIsSubmitting(true);
    setProgress(file ? 5 : null);

    try {
      const result = await createDrop({
        text,
        file,
        durationMinutes: duration,
        onProgress: (pct) => setProgress(pct),
      });
      setNowMs(Date.now());
      setPurged(false);
      setCreated(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save and generate code.';
      setError(message);
    } finally {
      setIsSubmitting(false);
      setProgress(null);
    }
  };

  const handleCopyCode = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setError('Could not copy automatically. Select the code manually.');
    }
  };

  const handleReset = () => {
    setCreated(null);
    setPurged(false);
    setText('');
    setFile(null);
    setError(null);
    setCopiedCode(false);
    setCopiedText(false);
    setCopiedLink(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  if (created) {
    const remaining = formatRemainingTime(created.expiresAtMs, nowMs);
    const contentSummary =
      created.kind === 'both'
        ? `Text + ${created.fileName} · ${formatFileSize(created.fileSize)}`
        : created.kind === 'text'
          ? 'Text snippet'
          : `${created.fileName} · ${formatFileSize(created.fileSize)}`;

    return (
      <section aria-labelledby="send-heading" className="flex flex-col">
        <div className="flex items-baseline justify-between gap-4">
          <h1
            id="send-heading"
            className="text-xl font-semibold tracking-tight text-[#111827]"
          >
            Sender
          </h1>
          <button
            type="button"
            onClick={handleReset}
            className="text-sm font-medium text-[#6B7280] underline decoration-neutral-300 underline-offset-4 hover:text-[#111827] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#111827] whitespace-nowrap shrink-0"
          >
            Send another
          </button>
        </div>

        <div className="mt-6 rounded-xl border border-neutral-200/80 bg-[#F8FAFC] px-6 py-7">
          <p className="text-xs font-medium text-[#6B7280]">Secret code</p>
          <p
            data-testid="generated-code"
            className="mt-2 font-mono text-4xl font-semibold tracking-[0.22em] text-[#111827] tabular-nums select-all sm:text-5xl"
          >
            {created.code}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-[#6B7280] tabular-nums">
            <span>{contentSummary}</span>
            <span aria-hidden="true">·</span>
            <span className={remaining.expired ? 'text-[#B91C1C]' : 'font-medium text-[#0F766E]'}>
              {remaining.expired
                ? purged
                  ? 'Expired and deleted'
                  : 'Expired'
                : `Expires in ${remaining.label}`}
            </span>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            {!remaining.expired && (
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#111827] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1F2937] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111827] whitespace-nowrap shrink-0"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>Copy code</span>
                  </>
                )}
              </button>
            )}

            {created.textContent && !remaining.expired && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(created.textContent);
                    setCopiedText(true);
                    setTimeout(() => setCopiedText(false), 1800);
                  } catch {
                    setError('Could not copy automatically.');
                  }
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-medium text-[#111827] hover:bg-neutral-50 whitespace-nowrap shrink-0"
              >
                {copiedText ? (
                  <>
                    <Check className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                    <span className="text-[#0F766E]">Copied text</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
                    <span>Copy text</span>
                  </>
                )}
              </button>
            )}

            {!remaining.expired && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const shareUrl = buildReceiverShareUrl(
                      created.code,
                      typeof window !== 'undefined' ? window.location.origin : undefined,
                    );
                    await navigator.clipboard.writeText(shareUrl);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 1800);
                  } catch {
                    setError('Could not copy link automatically.');
                  }
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-medium text-[#111827] hover:bg-neutral-50 whitespace-nowrap shrink-0"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                    <span className="text-[#0F766E]">Copied link</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
            )}

            {!remaining.expired && (
              <Link
                href={`/receiver?code=${created.code}`}
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[#6B7280] hover:text-[#111827] whitespace-nowrap shrink-0"
              >
                <span>Open in Receiver</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="send-heading" className="flex flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1
          id="send-heading"
          className="text-xl font-semibold tracking-tight text-[#111827]"
        >
          Sender
        </h1>
        <span className="text-xs text-[#6B7280]">
          Text, 1 file (10 MB max), or both
        </span>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-5">
        <div>
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="drop-text" className="text-sm font-medium text-[#374151]">
              Text
            </label>
            <div className="flex items-center gap-4">
              {text.length > 0 && (
                <span className="text-xs text-[#9CA3AF] tabular-nums">
                  {text.length.toLocaleString()} chars
                </span>
              )}
              {text.trim().length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyEnteredText}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280] hover:text-[#111827] whitespace-nowrap shrink-0"
                >
                  {copiedText ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                      <span className="text-[#0F766E]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy text</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
          <div className="mt-2 rounded-xl border border-neutral-200/90 bg-[#F8FAFC] px-4 py-3 transition-colors focus-within:border-[#111827] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#111827]/5">
            <textarea
              id="drop-text"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (error) setError(null);
              }}
              maxLength={MAX_TEXT_LENGTH}
              rows={5}
              placeholder="Paste or type text here (optional if attaching a file)..."
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#111827] placeholder:text-neutral-400 focus:outline-none"
            />
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl px-4 py-4 transition-colors ${
            file
              ? 'border border-neutral-200 bg-[#F8FAFC]'
              : isDragging
                ? 'border border-dashed border-[#0F766E] bg-[#0F766E]/5'
                : 'border border-dashed border-neutral-300 bg-[#FAFAFA]/70 hover:border-neutral-400'
          }`}
        >
          <input
            ref={fileInputRef}
            id="drop-file"
            type="file"
            multiple={false}
            aria-label="Choose one file to upload"
            onChange={(e) => handleFileList(e.target.files)}
            className="sr-only"
          />

          {file ? (
            <div className="flex items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white">
                  <FileKindIcon mimeType={file.type} fileName={file.name} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#111827]">
                    {file.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[#6B7280] tabular-nums">
                    {formatFileSize(file.size)} · Original quality
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-sm font-medium text-[#6B7280] underline decoration-neutral-300 underline-offset-4 hover:text-[#111827] whitespace-nowrap"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  aria-label="Remove selected file"
                  className="inline-flex min-h-10 items-center gap-1 text-sm text-[#6B7280] hover:text-[#B91C1C] whitespace-nowrap"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-[#111827] hover:text-[#0F766E] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#111827]"
              >
                <Upload className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
                <span>Attach one file or drop it here</span>
              </button>
              <p className="text-xs text-[#6B7280] tabular-nums">
                Up to {formatFileSize(MAX_FILE_SIZE_BYTES)} · Exact original file
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <span className="text-sm font-medium text-[#374151]">Expires in</span>
          <div
            role="radiogroup"
            aria-label="Expiration time"
            className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 p-1"
          >
            {DURATION_OPTIONS.map((opt) => {
              const active = duration === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setDuration(opt)}
                  className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    active
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  {DURATION_LABELS[opt]}
                </button>
              );
            })}
          </div>
        </div>

        {isSubmitting && progress !== null && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
            <div
              className="h-full bg-[#0F766E] transition-all duration-200"
              style={{ width: `${Math.max(8, progress)}%` }}
            />
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm font-medium text-[#B91C1C]">
            {error}
          </p>
        )}

        <div className="pt-1">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#111827] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111827] whitespace-nowrap shrink-0"
          >
            {isSubmitting
              ? progress !== null
                ? `Saving (${progress}%)`
                : 'Saving...'
              : 'Generate code'}
          </button>
        </div>
      </form>
    </section>
  );
}
