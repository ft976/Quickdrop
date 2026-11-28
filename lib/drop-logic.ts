export const DURATION_OPTIONS = [10, 30, 60, 120] as const;

export type DurationMinutes = (typeof DURATION_OPTIONS)[number];

export const DURATION_LABELS: Record<DurationMinutes, string> = {
  10: '10 min',
  30: '30 min',
  60: '1 hr',
  120: '2 hr',
};

export const MAX_TEXT_LENGTH = 200_000;
export const MAX_FILE_NAME_LENGTH = 255;
export const MAX_MIME_TYPE_LENGTH = 128;
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_FALLBACK_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const CHUNK_CHAR_SIZE = 600_000;
export const MAX_CHUNKS = 25;
export const HISTORY_RETENTION_MS = 2 * 24 * 60 * 60 * 1000; // 2 days
export const DROP_CODE_REGEX = /^[0-9]{6}$/;

export function generateSecretCode(
  randomFn?: (maxExclusive: number) => number,
): string {
  if (randomFn) {
    const num = 100_000 + (Math.abs(Math.floor(randomFn(900_000))) % 900_000);
    return String(num);
  }
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    const num = 100_000 + (arr[0] % 900_000);
    return String(num);
  }
  const num = 100_000 + Math.floor(Math.random() * 900_000);
  return String(num);
}

export function generateManageToken(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeSecretCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

export function isValidSecretCode(code: string): boolean {
  return DROP_CODE_REGEX.test(code);
}

export function isAllowedDuration(minutes: number): minutes is DurationMinutes {
  return (DURATION_OPTIONS as readonly number[]).includes(minutes);
}

export function computeExpiryDate(
  nowMs: number,
  durationMinutes: DurationMinutes,
): Date {
  return new Date(nowMs + durationMinutes * 60 * 1000);
}

export function formatDurationClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatRemainingTime(
  expiresAtMs: number,
  nowMs: number,
): { expired: boolean; label: string; secondsLeft: number } {
  const diffMs = expiresAtMs - nowMs;
  if (diffMs <= 0) {
    return { expired: true, label: 'Expired', secondsLeft: 0 };
  }
  const totalSeconds = Math.ceil(diffMs / 1000);
  return {
    expired: false,
    label: formatDurationClock(diffMs),
    secondsLeft: totalSeconds,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  const mb = bytes / (1024 * 1024);
  return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(2)} MB`;
}

export function sanitizeFileName(name: string): string {
  const cleaned = name.trim().replace(/[/\\?%*:|"<>]/g, '_');
  if (!cleaned) return 'file';
  return cleaned.slice(0, MAX_FILE_NAME_LENGTH);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function splitBase64IntoChunks(
  base64: string,
  chunkSize: number = CHUNK_CHAR_SIZE,
): string[] {
  if (!base64) return [];
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += chunkSize) {
    chunks.push(base64.slice(i, i + chunkSize));
  }
  return chunks;
}

export function reassembleBase64Chunks(
  chunks: Array<{ index: number; data: string }>,
): string {
  return [...chunks]
    .sort((a, b) => a.index - b.index)
    .map((c) => c.data)
    .join('');
}

export function validateTextInput(text: string): { valid: boolean; error?: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { valid: false, error: 'Paste or type some text first.' };
  }
  if (text.length > MAX_TEXT_LENGTH) {
    return {
      valid: false,
      error: `Text exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit.`,
    };
  }
  return { valid: true };
}

export function validateFileInput(file: {
  name: string;
  size: number;
}): { valid: boolean; error?: string } {
  if (!file || !file.name) {
    return { valid: false, error: 'Choose a file to upload.' };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'Selected file is empty.' };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File exceeds the ${formatFileSize(MAX_FILE_SIZE_BYTES)} limit.`,
    };
  }
  return { valid: true };
}

export function validateCombinedDropInput(
  text: string,
  file: { name: string; size: number } | null,
): { valid: boolean; hasText: boolean; hasFile: boolean; error?: string } {
  const hasText = text.trim().length > 0;
  const hasFile = file !== null;

  if (!hasText && !hasFile) {
    return {
      valid: false,
      hasText: false,
      hasFile: false,
      error: 'Enter text, attach a file, or provide both.',
    };
  }
  if (hasText && text.length > MAX_TEXT_LENGTH) {
    return {
      valid: false,
      hasText: true,
      hasFile,
      error: `Text exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit.`,
    };
  }
  if (hasFile && file) {
    const fileCheck = validateFileInput(file);
    if (!fileCheck.valid) {
      return {
        valid: false,
        hasText,
        hasFile: true,
        error: fileCheck.error,
      };
    }
  }
  return { valid: true, hasText, hasFile };
}

export function canPreviewMimeType(
  mimeType: string,
  fileName: string,
): 'image' | 'pdf' | 'text' | 'none' {
  const lowerMime = (mimeType || '').toLowerCase();
  const lowerName = (fileName || '').toLowerCase();
  if (lowerMime.startsWith('image/')) return 'image';
  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) return 'pdf';
  if (
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    /\.(txt|md|csv|json|log|xml|yaml|yml)$/.test(lowerName)
  ) {
    return 'text';
  }
  return 'none';
}

export interface TrackedDrop {
  code: string;
  expiresAtMs: number;
  chunkCount: number;
  isPaused?: boolean;
}

export interface DropHistoryItem {
  code: string;
  kind: 'text' | 'file' | 'both';
  label: string;
  fileName: string;
  fileSize: number;
  durationMinutes: DurationMinutes;
  createdAtMs: number;
  expiresAtMs: number;
  historyExpiresAtMs: number;
  chunkCount: number;
  isPaused: boolean;
  pausedRemainingMs: number;
  manageToken: string;
  nonce: number;
  dataDeleted: boolean;
}

export function makeTextPreviewLabel(text: string): string {
  const singleLine = text.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= 50) return singleLine;
  return `${singleLine.slice(0, 47)}...`;
}

export function upsertTrackedDrop(
  list: TrackedDrop[],
  item: TrackedDrop,
): TrackedDrop[] {
  const filtered = list.filter((entry) => entry.code !== item.code);
  return [...filtered, item];
}

export function removeTrackedDrop(
  list: TrackedDrop[],
  code: string,
): TrackedDrop[] {
  return list.filter((entry) => entry.code !== code);
}

export function upsertDropHistory(
  list: DropHistoryItem[],
  item: DropHistoryItem,
): DropHistoryItem[] {
  const filtered = list.filter((entry) => entry.code !== item.code);
  return [item, ...filtered];
}

export function updateDropHistoryItem(
  list: DropHistoryItem[],
  code: string,
  patch: Partial<DropHistoryItem>,
): DropHistoryItem[] {
  return list.map((item) => (item.code === code ? { ...item, ...patch } : item));
}

export function pruneExpiredHistory(
  list: DropHistoryItem[],
  nowMs: number,
): DropHistoryItem[] {
  return list.filter((item) => item.historyExpiresAtMs > nowMs);
}

export function partitionTrackedDropsByExpiry(
  list: TrackedDrop[],
  nowMs: number,
): { expired: TrackedDrop[]; active: TrackedDrop[] } {
  const expired: TrackedDrop[] = [];
  const active: TrackedDrop[] = [];
  for (const item of list) {
    if (!item.isPaused && item.expiresAtMs <= nowMs) {
      expired.push(item);
    } else {
      active.push(item);
    }
  }
  return { expired, active };
}
