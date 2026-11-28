import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_CHAR_SIZE,
  HISTORY_RETENTION_MS,
  MAX_CHUNKS,
  MAX_FILE_SIZE_BYTES,
  base64ToBytes,
  bytesToBase64,
  canPreviewMimeType,
  computeExpiryDate,
  formatFileSize,
  formatRemainingTime,
  generateManageToken,
  generateSecretCode,
  isAllowedDuration,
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
  validateFileInput,
  validateTextInput,
} from './drop-logic';
import {
  SITE_URL,
  buildReceiverShareUrl,
  getCanonicalBaseUrl,
} from './site';

test('generateSecretCode and generateManageToken produce valid identifiers', () => {
  const code = generateSecretCode();
  assert.equal(isValidSecretCode(code), true);
  assert.equal(code.length, 6);
  assert.equal(generateSecretCode(() => 0), '100000');
  assert.equal(generateSecretCode(() => 899999), '999999');

  const token = generateManageToken();
  assert.equal(token.length, 32);
  assert.match(token, /^[0-9a-f]{32}$/);
});

test('normalizeSecretCode strips non-digits and caps at 6 digits', () => {
  assert.equal(normalizeSecretCode('12-34 5678'), '123456');
  assert.equal(normalizeSecretCode('abc987'), '987');
  assert.equal(isValidSecretCode('12345'), false);
  assert.equal(isValidSecretCode('123456'), true);
});

test('duration and expiry calculations', () => {
  assert.equal(isAllowedDuration(10), true);
  assert.equal(isAllowedDuration(30), true);
  assert.equal(isAllowedDuration(60), true);
  assert.equal(isAllowedDuration(120), true);
  assert.equal(isAllowedDuration(45), false);

  const now = 1_700_000_000_000;
  const expiry = computeExpiryDate(now, 30);
  assert.equal(expiry.getTime(), now + 30 * 60 * 1000);
});

test('formatRemainingTime handles minutes, hours, and expired states', () => {
  const now = 1_000_000;
  assert.deepEqual(formatRemainingTime(now - 1, now), {
    expired: true,
    label: 'Expired',
    secondsLeft: 0,
  });
  assert.equal(formatRemainingTime(now + 65_000, now).label, '01:05');
  assert.equal(formatRemainingTime(now + 3_665_000, now).label, '1:01:05');
});

test('binary file round-trip preserves exact original bytes', () => {
  const original = new Uint8Array(256);
  for (let i = 0; i < original.length; i++) {
    original[i] = (i * 17 + 5) % 256;
  }
  const base64 = bytesToBase64(original);
  const chunks = splitBase64IntoChunks(base64, 50);
  const reassembled = reassembleBase64Chunks(
    chunks.map((data, index) => ({ index, data })).reverse(),
  );
  const restored = base64ToBytes(reassembled);
  assert.deepEqual(restored, original);
});

test('combined text + file validation and 10 MB capacity enforce bounds', () => {
  assert.equal(MAX_FILE_SIZE_BYTES, 10 * 1024 * 1024);
  const maxBase64Chars = Math.ceil((MAX_FILE_SIZE_BYTES * 4) / 3);
  assert.ok(Math.ceil(maxBase64Chars / CHUNK_CHAR_SIZE) <= MAX_CHUNKS);

  assert.equal(validateCombinedDropInput('', null).valid, false);
  assert.deepEqual(validateCombinedDropInput('hello', null), {
    valid: true,
    hasText: true,
    hasFile: false,
  });
  assert.deepEqual(
    validateCombinedDropInput('', { name: 'a.pdf', size: 1024 }),
    { valid: true, hasText: false, hasFile: true },
  );
  assert.deepEqual(
    validateCombinedDropInput('notes', { name: 'a.pdf', size: 1024 }),
    { valid: true, hasText: true, hasFile: true },
  );
  assert.equal(
    validateCombinedDropInput('notes', { name: 'big.bin', size: 10 * 1024 * 1024 + 1 }).valid,
    false,
  );

  assert.equal(validateTextInput('   ').valid, false);
  assert.equal(validateFileInput({ name: 'doc.pdf', size: 0 }).valid, false);
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(10 * 1024 * 1024), '10 MB');
  assert.equal(sanitizeFileName('a/b:c?.pdf'), 'a_b_c_.pdf');
  assert.equal(canPreviewMimeType('application/pdf', 'a.pdf'), 'pdf');
  assert.equal(canPreviewMimeType('image/png', 'pic.png'), 'image');
  assert.equal(canPreviewMimeType('text/plain', 'notes.txt'), 'text');
  assert.equal(canPreviewMimeType('application/zip', 'archive.zip'), 'none');
});

test('tracked drop pause filtering and 2-day history auto-pruning', () => {
  let list = upsertTrackedDrop([], { code: '111111', expiresAtMs: 1000, chunkCount: 0 });
  list = upsertTrackedDrop(list, {
    code: '222222',
    expiresAtMs: 1000,
    chunkCount: 2,
    isPaused: true,
  });
  const { expired, active } = partitionTrackedDropsByExpiry(list, 2000);
  assert.deepEqual(expired.map((d) => d.code), ['111111']);
  assert.deepEqual(active.map((d) => d.code), ['222222']);
  assert.deepEqual(removeTrackedDrop(list, '111111').map((d) => d.code), ['222222']);

  assert.equal(makeTextPreviewLabel('  hello   world  '), 'hello world');
  const createdAt = 10_000;
  let hist = upsertDropHistory([], {
    code: '123456',
    kind: 'both',
    label: 'hello',
    fileName: 'doc.pdf',
    fileSize: 512,
    durationMinutes: 10,
    createdAtMs: createdAt,
    expiresAtMs: createdAt + 600_000,
    historyExpiresAtMs: createdAt + HISTORY_RETENTION_MS,
    chunkCount: 1,
    isPaused: false,
    pausedRemainingMs: 0,
    manageToken: 'a'.repeat(32),
    nonce: 0,
    dataDeleted: false,
  });

  hist = updateDropHistoryItem(hist, '123456', { isPaused: true, pausedRemainingMs: 500_000 });
  assert.equal(hist[0].isPaused, true);
  assert.equal(pruneExpiredHistory(hist, createdAt + HISTORY_RETENTION_MS - 1).length, 1);
  assert.equal(pruneExpiredHistory(hist, createdAt + HISTORY_RETENTION_MS).length, 0);
});

test('site URL configuration targets deployed Vercel domain', () => {
  assert.equal(SITE_URL, 'https://quickdrop-hazel.vercel.app');
  assert.equal(getCanonicalBaseUrl(), 'https://quickdrop-hazel.vercel.app');
  assert.equal(
    buildReceiverShareUrl('123456'),
    'https://quickdrop-hazel.vercel.app/receiver?code=123456',
  );
  assert.equal(
    buildReceiverShareUrl('654321', 'https://quickdrop-hazel.vercel.app/'),
    'https://quickdrop-hazel.vercel.app/receiver?code=654321',
  );
});
