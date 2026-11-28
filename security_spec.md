# Security Specification: Temporary Drop Sharing

## Phase 0: Data Invariants

1. **No Enumeration (`list` disabled)**: Clients can NEVER list `/drops`, `/drops/{dropId}/chunks`, or `/drops/{dropId}/control`. Access requires knowing the exact 6-digit secret code (`^[0-9]{6}$`).
2. **Strict Expiration & Pause Gate**: Both `get` on `/drops/{dropId}` and `get` on `/drops/{dropId}/chunks/{chunkId}` enforce `isPaused == false && expiresAt > request.time`. When paused or expired, Firestore denies reads.
3. **Owner-Authenticated Pause / Resume Updates**: Once created, drop content (`textContent`, `fileName`, `mimeType`, `fileSize`, `chunkCount`, `durationMinutes`, `createdAt`) is permanently immutable. Only `/drops/{dropId}` state fields (`isPaused`, `pausedRemainingMs`, `expiresAt`, `updatedAt`) can be updated, and ONLY atomically alongside `/drops/{dropId}/control/owner` with matching `manageToken`, `nonce == existing().nonce + 1`, and `proof == manageToken + ':' + string(nonce)`.
4. **Private Control Document (`allow read: if false`)**: Clients can never read `/drops/{dropId}/control/{controlId}` (`allow read: if false`), preventing anyone other than the creator who holds `manageToken` from pausing or resuming a session.
5. **Expiry-Only Deletion**: Deletion (`allow delete`) on `/drops/{dropId}` is strictly forbidden while active (`expiresAt > request.time`) and permitted only once `expiresAt <= request.time` so expired records, chunks, and control documents are automatically purged.
6. **Strict Payload & Size Bounds**: Every string field has an explicit `.size()` ceiling (`textContent <= 200000`, `fileName <= 255`, `mimeType <= 128`, `storagePath <= 512`, `storageUrl <= 2048`, `chunk.data <= 700000`), `kind` is in `['text', 'file', 'both']`, `fileSize <= 10485760` (10 MB), `durationMinutes` is strictly in `[10, 30, 60, 120]`, and `createdAt == request.time`.
7. **Master Gate for Chunks**: Chunk documents in `/drops/{dropId}/chunks/{chunkId}` can only be created or read if the parent `/drops/{dropId}` exists, is unexpired (and unpaused for reads), has `storageType == 'firestore_chunks'`, and `chunkId` matches the chunk index within `0 <= index < parent.chunkCount`.
8. **Zero Shadow Fields**: All writes enforce exact `keys().hasAll(...) && keys().hasOnly(...)` matching `firebase-blueprint.json`.

## The "Dirty Dozen" Adversarial Payloads

1. **List Enumeration Attack**: `getDocs(collection(db, 'drops'))` -> MUST return `PERMISSION_DENIED`.
2. **Expired Drop Read**: `getDoc(doc(db, 'drops', '123456'))` when `expiresAt <= request.time` -> MUST return `PERMISSION_DENIED`.
3. **Paused Drop Read**: `getDoc(doc(db, 'drops', '123456'))` when `isPaused == true` -> MUST return `PERMISSION_DENIED`.
4. **Invalid Document ID Poisoning**: `setDoc(doc(db, 'drops', 'not-6-digits'), validPayload)` -> MUST return `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: `setDoc(doc(db, 'drops', '123456'), { ...validPayload, isAdmin: true })` -> MUST return `PERMISSION_DENIED`.
6. **Backdated or Fake `createdAt` Timestamp**: `setDoc(doc(db, 'drops', '123456'), { ...validPayload, createdAt: Timestamp.fromMillis(0) })` -> MUST return `PERMISSION_DENIED`.
7. **Excessive Expiry Window (1 year)**: `setDoc(doc(db, 'drops', '123456'), { ...validPayload, expiresAt: oneYearLater })` -> MUST return `PERMISSION_DENIED`.
8. **Disallowed Duration Value (`durationMinutes: 999`)**: -> MUST return `PERMISSION_DENIED`.
9. **Oversized File (> 10 MB) or `textContent` (> 200KB)**: -> MUST return `PERMISSION_DENIED`.
10. **Content Mutation / Tampering After Create**: `updateDoc(doc(db, 'drops', '123456'), { textContent: 'tampered' })` -> MUST return `PERMISSION_DENIED`.
11. **Unauthorized Pause Without Matching `manageToken` / `control/owner` Proof**: -> MUST return `PERMISSION_DENIED`.
12. **Reading Private `control/owner` Document**: `getDoc(doc(db, 'drops', '123456', 'control', 'owner'))` -> MUST return `PERMISSION_DENIED`.
