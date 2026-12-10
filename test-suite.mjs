import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deletePad, getPad, getPadVersion, getSyncPad, savePad } from './src/lib/db.ts';
import { computeAuthProof, decryptPad, encryptPad } from './src/lib/crypto.ts';

process.env.TURSO_DATABASE_URL = 'file::memory:';
const defaults = { encryptedContent: 'encrypted data', authProof: 'proof', expectedVersion: 0 };

test('competing creates and edits each produce one winner', async () => {
  const save = expectedVersion => savePad({ ...defaults, slug: 'race', expectedVersion });
  for (const version of [0, 1]) {
    const results = await Promise.allSettled([save(version), save(version)]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    assert.match(results.find(r => r.status === 'rejected').reason.message, /CONCURRENCY_CONFLICT/);
  }
  assert.equal((await getPadVersion('race')).version, 2);
});

test('burn begins when enabled and metadata never consumes it', async () => {
  const pad = { ...defaults, slug: 'burn' };
  await savePad(pad);
  await getPad('burn');
  await savePad({ ...pad, expectedVersion: 1, burnAfterRead: true });
  assert.equal((await getPadVersion('burn')).version, 2);
  assert.equal((await getSyncPad('burn')).encrypted_content, null);
  const reads = await Promise.all([getPad('burn'), getPad('burn')]);
  assert.equal(reads.filter(Boolean).length, 1);
  assert.equal(await getPadVersion('burn'), undefined);
  await assert.rejects(savePad({ ...pad, expectedVersion: 2 }), /CONCURRENCY_CONFLICT/);
});

test('expired names can be reclaimed and password rotation replaces write access', async () => {
  const pad = { ...defaults, slug: 'expiry' };
  await savePad({ ...pad, expiresAt: Date.now() - 1 });
  assert.equal(await getPadVersion('expiry'), undefined);
  await savePad({ ...pad, authProof: 'new' });
  await savePad({ ...pad, expectedVersion: 1, authProof: 'new', nextAuthProof: 'rotated' });
  await assert.rejects(deletePad('expiry', 'new'), /AUTH_FAILED/);
  assert.equal(await deletePad('expiry', 'rotated'), true);
  assert.equal(await deletePad('expiry', 'rotated'), false);
});

test('encrypted primary and decoy content round-trip and bind to the pad name', async () => {
  const data = { tabs: [{ id: '1', title: 'Note', content: 'private note', language: 'text' }], activeTabId: '1' };
  const decoyData = { tabs: [{ ...data.tabs[0], content: 'shopping list' }], activeTabId: '1' };
  const encrypted = await encryptPad({ data, primaryPassword: 'primary', decoyPassword: 'decoy', decoyData, slug: 'note' });
  assert.ok(!encrypted.includes('private note'));
  assert.deepEqual((await decryptPad(encrypted, 'primary', 'note')).data, data);
  const decoy = await decryptPad(encrypted, 'decoy', 'note');
  assert.equal(decoy.isDecoy, true);
  assert.deepEqual(decoy.data, decoyData);
  assert.equal((await decryptPad(encrypted, 'wrong', 'note')).success, false);
  assert.equal((await decryptPad(encrypted, 'primary', 'other')).success, false);
  assert.equal(await computeAuthProof('primary', 'NOTE'), await computeAuthProof('primary', 'note'));
});
