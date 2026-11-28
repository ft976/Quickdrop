import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.join(process.cwd(), 'DRAFT_firestore.rules');

test('Firestore rules enforce Eight Pillars constraints', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Pillar: Global default-deny safety net
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);

  // Pillar: No list queries allowed anywhere
  assert.match(rules, /allow list: if false;/);

  // Pillar: Strict 6-digit code path hardening
  assert.match(rules, /isValidDropCode\(dropId\)/);
  assert.match(rules, /\^\[0-9\]\{6\}\$/);

  // Pillar: Combined text + file support & unpaused active expiration gate on reads
  assert.match(rules, /data\.kind in \['text', 'file', 'both'\]/);
  assert.match(rules, /existing\(\)\.isPaused == false && existing\(\)\.expiresAt > request\.time/);

  // Pillar: Strict keys().hasAll and keys().hasOnly
  assert.match(rules, /data\.keys\(\)\.hasAll/);
  assert.match(rules, /data\.keys\(\)\.hasOnly/);

  // Pillar: Temporal integrity on createdAt
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);

  // Pillar: Private control document unreadable and atomic pause/resume updates
  assert.match(rules, /match \/control\/\{controlId\} \{\s*allow read: if false;/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['isPaused', 'pausedRemainingMs', 'expiresAt', 'updatedAt'\]\)/);
  assert.match(rules, /allow delete: if isValidDropCode\(dropId\) &&\s*resource != null &&\s*existing\(\)\.expiresAt <= request\.time;/);
});
