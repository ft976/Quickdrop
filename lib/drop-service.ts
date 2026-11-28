import {
  Timestamp,
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  CHUNK_CHAR_SIZE,
  DropHistoryItem,
  DurationMinutes,
  HISTORY_RETENTION_MS,
  MAX_CHUNKS,
  MAX_FALLBACK_FILE_SIZE_BYTES,
  MAX_MIME_TYPE_LENGTH,
  TrackedDrop,
  base64ToBytes,
  bytesToBase64,
  computeExpiryDate,
  generateManageToken,
  generateSecretCode,
  isValidSecretCode,
  makeTextPreviewLabel,
  normalizeSecretCode,
  partitionTrackedDropsByExpiry,
  pruneExpiredHistory,
  reassembleBase64Chunks,
  removeTrackedDrop,
  sanitizeFileName,
  splitBase64IntoChunks,
  updateDropHistoryItem,
  upsertDropHistory,
  upsertTrackedDrop,
  validateCombinedDropInput,
} from './drop-logic';
import {
  OperationType,
  buildFirestoreErrorInfo,
  db,
  handleFirestoreError,
} from './firebase';

export type DropKind = 'text' | 'file' | 'both';
export type DropStorageType = 'inline' | 'storage' | 'firestore_chunks';

export interface CreateDropInput {
  text: string;
  file: File | null;
  durationMinutes: DurationMinutes;
  onProgress?: (pct: number) => void;
}

export interface CreatedDropResult {
  code: string;
  kind: DropKind;
  storageType: DropStorageType;
  textContent: string;
  fileName: string;
  fileSize: number;
  chunkCount: number;
  durationMinutes: DurationMinutes;
  expiresAtMs: number;
}

export interface ReceivedDropResult {
  code: string;
  kind: DropKind;
  storageType: DropStorageType;
  textContent: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  chunkCount: number;
  downloadUrl: string;
  durationMinutes: DurationMinutes;
  expiresAtMs: number;
  previewText?: string;
}

export class DropNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DropNotFoundError';
  }
}

class CodeCollisionError extends Error {
  constructor() {
    super('Code already in use.');
    this.name = 'CodeCollisionError';
  }
}

export const TRACKED_STORAGE_KEY = 'quickdrop_tracked_v1';
export const HISTORY_STORAGE_KEY = 'quickdrop_history_v1';

function emitHistoryChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('quickdrop-history-change'));
  }
}

function readTrackedDrops(): TrackedDrop[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TRACKED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TrackedDrop =>
        item &&
        typeof item.code === 'string' &&
        isValidSecretCode(item.code) &&
        typeof item.expiresAtMs === 'number' &&
        typeof item.chunkCount === 'number',
    );
  } catch {
    return [];
  }
}

function writeTrackedDrops(list: TrackedDrop[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TRACKED_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function trackDropForCleanup(item: TrackedDrop): void {
  const current = readTrackedDrops();
  writeTrackedDrops(upsertTrackedDrop(current, item));
}

function untrackDrop(code: string): void {
  const current = readTrackedDrops();
  writeTrackedDrops(removeTrackedDrop(current, code));
}

export function parseDropHistory(raw: string): DropHistoryItem[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: DropHistoryItem[] = [];
    for (const item of parsed) {
      if (
        !item ||
        typeof item.code !== 'string' ||
        !isValidSecretCode(item.code) ||
        (item.kind !== 'text' && item.kind !== 'file' && item.kind !== 'both') ||
        typeof item.label !== 'string' ||
        typeof item.expiresAtMs !== 'number'
      ) {
        continue;
      }
      const createdAtMs =
        typeof item.createdAtMs === 'number' ? item.createdAtMs : Date.now();
      const historyExpiresAtMs =
        typeof item.historyExpiresAtMs === 'number'
          ? item.historyExpiresAtMs
          : createdAtMs + HISTORY_RETENTION_MS;

      valid.push({
        code: item.code,
        kind: item.kind,
        label: item.label,
        fileName: typeof item.fileName === 'string' ? item.fileName : '',
        fileSize: typeof item.fileSize === 'number' ? item.fileSize : 0,
        durationMinutes: item.durationMinutes,
        createdAtMs,
        expiresAtMs: item.expiresAtMs,
        historyExpiresAtMs,
        chunkCount: typeof item.chunkCount === 'number' ? item.chunkCount : 0,
        isPaused: Boolean(item.isPaused),
        pausedRemainingMs:
          typeof item.pausedRemainingMs === 'number' ? item.pausedRemainingMs : 0,
        manageToken: typeof item.manageToken === 'string' ? item.manageToken : '',
        nonce: typeof item.nonce === 'number' ? item.nonce : 0,
        dataDeleted: Boolean(item.dataDeleted),
      });
    }
    return valid;
  } catch {
    return [];
  }
}

export function getDropHistory(): DropHistoryItem[] {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY) || '[]';
  const parsed = parseDropHistory(raw);
  const pruned = pruneExpiredHistory(parsed, Date.now());
  if (pruned.length !== parsed.length) {
    writeDropHistory(pruned);
  }
  return pruned;
}

function writeDropHistory(list: DropHistoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list));
    emitHistoryChange();
  } catch {
    // Ignore storage quota errors
  }
}

function recordDropHistory(item: DropHistoryItem): void {
  if (typeof window === 'undefined') return;
  const current = getDropHistory();
  writeDropHistory(upsertDropHistory(current, item));
}

export function clearDropHistory(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(HISTORY_STORAGE_KEY);
    emitHistoryChange();
  } catch {
    // Ignore
  }
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  const msg = (err as { message?: string }).message || '';
  return (
    code === 'permission-denied' ||
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('PERMISSION_DENIED')
  );
}

function isTransactionRetryableError(err: unknown): boolean {
  if (err instanceof CodeCollisionError) return true;
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  return (
    code === 'aborted' ||
    code === 'already-exists' ||
    isPermissionDeniedError(err)
  );
}

/**
 * Atomically claims an unused 6-digit code in Firestore using runTransaction,
 * creating both `/drops/{code}` and `/drops/{code}/control/owner` together.
 */
async function claimUniqueDropWithTransaction(
  manageToken: string,
  buildPayload: (code: string) => Record<string, unknown>,
): Promise<string> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate = generateSecretCode();
    const dropRef = doc(db, 'drops', candidate);
    const controlRef = doc(db, 'drops', candidate, 'control', 'owner');
    const path = `drops/${candidate}`;

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(dropRef);
        if (snap.exists()) {
          throw new CodeCollisionError();
        }
        tx.set(dropRef, buildPayload(candidate));
        tx.set(controlRef, {
          manageToken,
          proof: `${manageToken}:0`,
          nonce: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      return candidate;
    } catch (err) {
      if (isTransactionRetryableError(err)) {
        if (isPermissionDeniedError(err)) {
          void deleteDoc(dropRef).catch(() => {});
        }
        continue;
      }
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
  throw new Error('Could not allocate a unique 6-digit code. Please try again.');
}

async function fileToExactBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  return bytesToBase64(new Uint8Array(buffer));
}

function base64ToExactBlob(base64: string, mimeType: string): Blob {
  const bytes = base64ToBytes(base64);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: mimeType || 'application/octet-stream' });
}

export async function createDrop(
  input: CreateDropInput,
): Promise<CreatedDropResult> {
  const { text, file, durationMinutes, onProgress } = input;
  const check = validateCombinedDropInput(
    text,
    file ? { name: file.name, size: file.size } : null,
  );
  if (!check.valid) {
    throw new Error(check.error || 'Enter text, attach a file, or provide both.');
  }

  const kind: DropKind =
    check.hasText && check.hasFile ? 'both' : check.hasFile ? 'file' : 'text';
  const textContent = check.hasText ? text : '';
  const manageToken = generateManageToken();

  let safeName = '';
  let mimeType = '';
  let fileSize = 0;
  let chunks: string[] = [];

  if (check.hasFile && file) {
    if (file.size > MAX_FALLBACK_FILE_SIZE_BYTES) {
      throw new Error('File exceeds the 10 MB limit.');
    }
    safeName = sanitizeFileName(file.name);
    mimeType = (file.type || 'application/octet-stream').slice(
      0,
      MAX_MIME_TYPE_LENGTH,
    );
    fileSize = file.size;

    onProgress?.(15);
    const base64 = await fileToExactBase64(file);
    chunks = splitBase64IntoChunks(base64, CHUNK_CHAR_SIZE);
    if (chunks.length === 0 || chunks.length > MAX_CHUNKS) {
      throw new Error('File exceeds the 10 MB limit.');
    }
    onProgress?.(30);
  }

  const storageType: DropStorageType =
    chunks.length > 0 ? 'firestore_chunks' : 'inline';
  const nowMs = Date.now();
  const expiresDate = computeExpiryDate(nowMs, durationMinutes);
  const expiresAt = Timestamp.fromDate(expiresDate);

  const code = await claimUniqueDropWithTransaction(manageToken, (candidate) => ({
    code: candidate,
    kind,
    storageType,
    textContent,
    fileName: safeName,
    mimeType,
    fileSize,
    storagePath: '',
    storageUrl: '',
    chunkCount: chunks.length,
    durationMinutes,
    isPaused: false,
    pausedRemainingMs: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    expiresAt,
  }));

  if (chunks.length > 0) {
    const docPath = `drops/${code}`;
    try {
      const batchSize = 4;
      for (let start = 0; start < chunks.length; start += batchSize) {
        const slice = chunks.slice(start, start + batchSize);
        await Promise.all(
          slice.map((chunkData, offset) => {
            const idx = start + offset;
            return setDoc(doc(db, 'drops', code, 'chunks', String(idx)), {
              index: idx,
              data: chunkData,
            });
          }),
        );
        const completed = Math.min(start + slice.length, chunks.length);
        onProgress?.(30 + Math.round((completed / chunks.length) * 70));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, docPath);
    }
  }

  const expiresAtMs = expiresDate.getTime();
  const historyExpiresAtMs = nowMs + HISTORY_RETENTION_MS;
  const label =
    kind === 'both'
      ? `${safeName} · ${makeTextPreviewLabel(textContent)}`
      : kind === 'file'
        ? safeName
        : makeTextPreviewLabel(textContent);

  trackDropForCleanup({
    code,
    expiresAtMs,
    chunkCount: chunks.length,
    isPaused: false,
  });

  recordDropHistory({
    code,
    kind,
    label,
    fileName: safeName,
    fileSize,
    durationMinutes,
    createdAtMs: nowMs,
    expiresAtMs,
    historyExpiresAtMs,
    chunkCount: chunks.length,
    isPaused: false,
    pausedRemainingMs: 0,
    manageToken,
    nonce: 0,
    dataDeleted: false,
  });

  return {
    code,
    kind,
    storageType,
    textContent,
    fileName: safeName,
    fileSize,
    chunkCount: chunks.length,
    durationMinutes,
    expiresAtMs,
  };
}

export async function createTextDrop(
  text: string,
  durationMinutes: DurationMinutes,
): Promise<CreatedDropResult> {
  return createDrop({ text, file: null, durationMinutes });
}

export async function createFileDrop(
  file: File,
  durationMinutes: DurationMinutes,
  onProgress?: (pct: number) => void,
): Promise<CreatedDropResult> {
  return createDrop({ text: '', file, durationMinutes, onProgress });
}

export async function pauseDropSession(rawCode: string): Promise<void> {
  const code = normalizeSecretCode(rawCode);
  if (!isValidSecretCode(code)) {
    throw new Error('Invalid code.');
  }

  const history = getDropHistory();
  const item = history.find((entry) => entry.code === code);
  if (!item || !item.manageToken) {
    throw new Error('Session controls are unavailable for this drop.');
  }
  if (item.isPaused || item.dataDeleted) return;

  const nowMs = Date.now();
  const remainingMs = Math.round(item.expiresAtMs - nowMs);
  if (remainingMs <= 0) {
    void purgeExpiredDrop(code, item.chunkCount);
    throw new Error('This session already expired.');
  }

  const pausedRemainingMs = Math.max(1000, Math.min(7_200_000, remainingMs));
  const pausedCeilingMs = Math.min(
    item.historyExpiresAtMs,
    nowMs + HISTORY_RETENTION_MS,
  );
  if (pausedCeilingMs <= nowMs) {
    throw new Error('This session has reached its 2-day limit.');
  }

  const nextNonce = item.nonce + 1;
  const dropRef = doc(db, 'drops', code);
  const controlRef = doc(db, 'drops', code, 'control', 'owner');

  const batch = writeBatch(db);
  batch.update(dropRef, {
    isPaused: true,
    pausedRemainingMs,
    expiresAt: Timestamp.fromDate(new Date(pausedCeilingMs)),
    updatedAt: serverTimestamp(),
  });
  batch.update(controlRef, {
    nonce: nextNonce,
    proof: `${item.manageToken}:${nextNonce}`,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      throw new Error('Session already expired or cannot be paused.');
    }
    handleFirestoreError(err, OperationType.UPDATE, `drops/${code}`);
  }

  trackDropForCleanup({
    code,
    expiresAtMs: pausedCeilingMs,
    chunkCount: item.chunkCount,
    isPaused: true,
  });
  writeDropHistory(
    updateDropHistoryItem(getDropHistory(), code, {
      isPaused: true,
      pausedRemainingMs,
      expiresAtMs: pausedCeilingMs,
      nonce: nextNonce,
    }),
  );
}

export async function resumeDropSession(rawCode: string): Promise<void> {
  const code = normalizeSecretCode(rawCode);
  if (!isValidSecretCode(code)) {
    throw new Error('Invalid code.');
  }

  const history = getDropHistory();
  const item = history.find((entry) => entry.code === code);
  if (!item || !item.manageToken) {
    throw new Error('Session controls are unavailable for this drop.');
  }
  if (!item.isPaused || item.dataDeleted) return;

  const nowMs = Date.now();
  if (item.historyExpiresAtMs <= nowMs) {
    void purgeExpiredDrop(code, item.chunkCount);
    throw new Error('This session has expired.');
  }

  const resumeMs = Math.max(
    1000,
    Math.min(7_200_000, item.pausedRemainingMs || item.durationMinutes * 60_000),
  );
  const newExpiresAtMs = nowMs + resumeMs;
  const nextNonce = item.nonce + 1;
  const dropRef = doc(db, 'drops', code);
  const controlRef = doc(db, 'drops', code, 'control', 'owner');

  const batch = writeBatch(db);
  batch.update(dropRef, {
    isPaused: false,
    pausedRemainingMs: 0,
    expiresAt: Timestamp.fromDate(new Date(newExpiresAtMs)),
    updatedAt: serverTimestamp(),
  });
  batch.update(controlRef, {
    nonce: nextNonce,
    proof: `${item.manageToken}:${nextNonce}`,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      throw new Error('Session already expired or cannot be resumed.');
    }
    handleFirestoreError(err, OperationType.UPDATE, `drops/${code}`);
  }

  trackDropForCleanup({
    code,
    expiresAtMs: newExpiresAtMs,
    chunkCount: item.chunkCount,
    isPaused: false,
  });
  writeDropHistory(
    updateDropHistoryItem(getDropHistory(), code, {
      isPaused: false,
      pausedRemainingMs: 0,
      expiresAtMs: newExpiresAtMs,
      nonce: nextNonce,
    }),
  );
}

/**
 * Deletes an expired drop, its file chunks, and its control document from Firestore,
 * while keeping the history metadata until the 2-day history window expires.
 */
export async function purgeExpiredDrop(
  rawCode: string,
  chunkCount: number = 0,
): Promise<boolean> {
  const code = normalizeSecretCode(rawCode);
  if (!isValidSecretCode(code)) return false;

  const chunksToTry = chunkCount > 0 ? chunkCount : MAX_CHUNKS;

  if (chunkCount > 0) {
    await Promise.all(
      Array.from({ length: chunksToTry }, (_, i) =>
        deleteDoc(doc(db, 'drops', code, 'chunks', String(i))).catch(() => {}),
      ),
    );
  }

  await deleteDoc(doc(db, 'drops', code, 'control', 'owner')).catch(() => {});

  try {
    await deleteDoc(doc(db, 'drops', code));
    untrackDrop(code);
    const history = getDropHistory();
    if (history.some((item) => item.code === code && !item.dataDeleted)) {
      writeDropHistory(
        updateDropHistoryItem(history, code, {
          dataDeleted: true,
          isPaused: false,
        }),
      );
    }
    return true;
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return false;
    }
    return false;
  }
}

/**
 * Sweeps expired Firestore drops (deleting file chunks + text immediately on expiry)
 * and auto-deletes local history records older than 2 days.
 */
export async function sweepExpiredDrops(): Promise<void> {
  const nowMs = Date.now();
  const list = readTrackedDrops();
  const { expired } = partitionTrackedDropsByExpiry(list, nowMs - 1000);

  // Also sweep any paused items whose 2-day ceiling has elapsed
  const historyRaw =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(HISTORY_STORAGE_KEY) || '[]'
      : '[]';
  const parsedHistory = parseDropHistory(historyRaw);
  const expiredPausedCodes = new Set(
    parsedHistory
      .filter((h) => h.historyExpiresAtMs <= nowMs - 1000 && !h.dataDeleted)
      .map((h) => h.code),
  );

  const toPurgeMap = new Map<string, number>();
  for (const item of expired) {
    toPurgeMap.set(item.code, item.chunkCount);
  }
  for (const h of parsedHistory) {
    if (
      (expiredPausedCodes.has(h.code) ||
        (!h.isPaused && !h.dataDeleted && h.expiresAtMs <= nowMs - 1000)) &&
      !toPurgeMap.has(h.code)
    ) {
      toPurgeMap.set(h.code, h.chunkCount);
    }
  }

  if (toPurgeMap.size > 0) {
    await Promise.all(
      Array.from(toPurgeMap.entries()).map(([code, chunkCount]) =>
        purgeExpiredDrop(code, chunkCount),
      ),
    );
  }

  // Prune local history entries past 2 days
  const latestHistory =
    typeof window !== 'undefined'
      ? parseDropHistory(window.localStorage.getItem(HISTORY_STORAGE_KEY) || '[]')
      : [];
  const prunedHistory = pruneExpiredHistory(latestHistory, nowMs);
  if (prunedHistory.length !== latestHistory.length) {
    writeDropHistory(prunedHistory);
  }
}

export async function fetchDropByCode(rawCode: string): Promise<ReceivedDropResult> {
  const code = normalizeSecretCode(rawCode);
  if (!isValidSecretCode(code)) {
    throw new DropNotFoundError('Enter a 6-digit secret code.');
  }

  const docPath = `drops/${code}`;
  let snap;
  try {
    snap = await getDoc(doc(db, 'drops', code));
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      const info = buildFirestoreErrorInfo(err, OperationType.GET, docPath);
      console.error('Firestore Error: ', JSON.stringify(info));
      const historyItem = getDropHistory().find((h) => h.code === code);
      if (historyItem?.isPaused) {
        throw new DropNotFoundError('This session is currently paused by the sender.');
      }
      const tracked = readTrackedDrops().find((t) => t.code === code);
      void purgeExpiredDrop(code, tracked?.chunkCount ?? historyItem?.chunkCount ?? 0);
      throw new DropNotFoundError('Code not found, paused, or expired.');
    }
    handleFirestoreError(err, OperationType.GET, docPath);
  }

  if (!snap.exists()) {
    throw new DropNotFoundError('No file or text found for that code.');
  }

  const data = snap.data() as {
    code: string;
    kind: DropKind;
    storageType: DropStorageType;
    textContent: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    storagePath: string;
    storageUrl: string;
    chunkCount: number;
    durationMinutes: DurationMinutes;
    isPaused?: boolean;
    expiresAt: Timestamp;
  };

  if (data.isPaused) {
    throw new DropNotFoundError('This session is currently paused by the sender.');
  }

  const expiresAtMs = data.expiresAt.toMillis();
  if (expiresAtMs <= Date.now()) {
    void purgeExpiredDrop(code, data.chunkCount || 0);
    throw new DropNotFoundError('This code has expired.');
  }

  trackDropForCleanup({
    code: data.code,
    expiresAtMs,
    chunkCount: data.chunkCount || 0,
    isPaused: false,
  });

  if (data.kind === 'text') {
    return {
      code: data.code,
      kind: 'text',
      storageType: data.storageType,
      textContent: data.textContent,
      fileName: '',
      mimeType: '',
      fileSize: 0,
      chunkCount: 0,
      downloadUrl: '',
      durationMinutes: data.durationMinutes,
      expiresAtMs,
    };
  }

  let downloadUrl = data.storageUrl;
  let previewText: string | undefined;

  if (data.storageType === 'firestore_chunks') {
    const chunkPromises = Array.from({ length: data.chunkCount }, (_, i) => {
      const chunkPath = `drops/${code}/chunks/${i}`;
      return getDoc(doc(db, 'drops', code, 'chunks', String(i))).catch((err) => {
        if (isPermissionDeniedError(err)) {
          const info = buildFirestoreErrorInfo(err, OperationType.GET, chunkPath);
          console.error('Firestore Error: ', JSON.stringify(info));
          void purgeExpiredDrop(code, data.chunkCount || 0);
          throw new DropNotFoundError('This code has expired or is paused.');
        }
        handleFirestoreError(err, OperationType.GET, chunkPath);
      });
    });

    const chunkSnaps = await Promise.all(chunkPromises);
    const chunks = chunkSnaps.map((chunkSnap, i) => {
      if (!chunkSnap.exists()) {
        throw new DropNotFoundError('File data is incomplete or expired.');
      }
      const chunkData = chunkSnap.data() as { index: number; data: string };
      return { index: chunkData.index ?? i, data: chunkData.data };
    });

    const base64 = reassembleBase64Chunks(chunks);
    const blob = base64ToExactBlob(base64, data.mimeType);
    downloadUrl = URL.createObjectURL(blob);

    if (
      data.mimeType.startsWith('text/') ||
      data.mimeType === 'application/json' ||
      /\.(txt|md|csv|json|log|xml|yaml|yml)$/i.test(data.fileName)
    ) {
      try {
        previewText = await blob.text();
      } catch {
        previewText = undefined;
      }
    }
  }

  return {
    code: data.code,
    kind: data.kind,
    storageType: data.storageType,
    textContent: data.textContent || '',
    fileName: data.fileName,
    mimeType: data.mimeType,
    fileSize: data.fileSize,
    chunkCount: data.chunkCount || 0,
    downloadUrl,
    durationMinutes: data.durationMinutes,
    expiresAtMs,
    previewText,
  };
}
