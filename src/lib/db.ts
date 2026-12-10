import { createClient, type Client } from '@libsql/client';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface PadRecord {
  slug: string;
  encrypted_content: string;
  version: number;
  expires_at: number | null;
  burn_after_read: number;
  view_count: number;
  updated_at: number;
}

const state = globalThis as typeof globalThis & { dbClient?: Client; initPromise?: Promise<unknown> };

async function database() {
  if (!state.dbClient) {
    const url = process.env.TURSO_DATABASE_URL || process.env.TURSO_URL || process.env.STORAGE_URL || 'file:data/codedpad.db';
    if (url.startsWith('file:') && !url.startsWith('file::memory:')) {
      fs.mkdirSync(path.dirname(path.resolve(url.slice(5))), { recursive: true });
    }
    state.dbClient = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || process.env.STORAGE_AUTH_TOKEN || process.env.TURSO_TOKEN });
  }
  state.initPromise ??= state.dbClient.batch([
    `CREATE TABLE IF NOT EXISTS pads (
      slug TEXT PRIMARY KEY, encrypted_content TEXT NOT NULL, auth_hash TEXT NOT NULL DEFAULT '',
      content_hash TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1, expires_at INTEGER,
      burn_after_read INTEGER NOT NULL DEFAULT 0, view_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
    'CREATE INDEX IF NOT EXISTS idx_pads_expires_at ON pads (expires_at)',
  ], 'write').catch(error => { state.initPromise = undefined; throw error; });
  await state.initPromise;
  return state.dbClient;
}

function purgeExpired(slug: string, now: number) {
  return { sql: 'DELETE FROM pads WHERE slug = ? AND expires_at > 0 AND expires_at <= ?', args: [slug, now] };
}

export async function getPadVersion(slug: string) {
  const db = await database();
  const result = await db.execute({
    sql: `SELECT slug, version, updated_at, burn_after_read FROM pads WHERE slug = ?
          AND (expires_at IS NULL OR expires_at <= 0 OR expires_at > ?)
          AND (burn_after_read = 0 OR view_count = 0)`,
    args: [slug, Date.now()],
  });
  return result.rows[0];
}

// Sync readers never increment views or retrieve a one-time ciphertext.
export async function getSyncPad(slug: string) {
  const db = await database();
  const result = await db.execute({
    sql: `SELECT slug, CASE WHEN burn_after_read = 0 THEN encrypted_content END AS encrypted_content,
          version, expires_at, burn_after_read, view_count, updated_at
          FROM pads WHERE slug = ? AND (expires_at IS NULL OR expires_at <= 0 OR expires_at > ?)`,
    args: [slug, Date.now()],
  });
  return result.rows[0] as unknown as PadRecord | undefined;
}

export async function getPad(slug: string): Promise<PadRecord | undefined> {
  const db = await database();
  const [, read] = await db.batch([
    purgeExpired(slug, Date.now()),
    { sql: `UPDATE pads SET view_count = view_count + 1 WHERE slug = ?
            AND (burn_after_read = 0 OR view_count = 0)
            RETURNING slug, encrypted_content, version, expires_at, burn_after_read, view_count, updated_at`, args: [slug] },
    { sql: 'DELETE FROM pads WHERE slug = ? AND burn_after_read = 1 AND view_count >= 1', args: [slug] },
  ], 'write');
  return read.rows[0] as unknown as PadRecord | undefined;
}

function hashProof(proof: string) {
  return crypto.createHash('sha256').update(proof).digest('hex');
}

export async function savePad({ slug, encryptedContent, authProof, nextAuthProof, expectedVersion, expiresAt, burnAfterRead }: {
  slug: string; encryptedContent: string; authProof: string; nextAuthProof?: string; expectedVersion?: number;
  expiresAt?: number | null; burnAfterRead?: boolean;
}) {
  const db = await database();
  const now = Date.now();
  const proof = hashProof(authProof);
  const newHash = nextAuthProof ? hashProof(nextAuthProof) : proof;
  const [, previous, write] = await db.batch([
    purgeExpired(slug, now),
    { sql: 'SELECT auth_hash FROM pads WHERE slug = ?', args: [slug] },
    {
      sql: `INSERT INTO pads (slug, encrypted_content, auth_hash, content_hash, expires_at, burn_after_read, created_at, updated_at)
            SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ? = 0 OR EXISTS (SELECT 1 FROM pads WHERE slug = ?)
            ON CONFLICT(slug) DO UPDATE SET
              encrypted_content = excluded.encrypted_content, auth_hash = excluded.auth_hash, content_hash = excluded.content_hash,
              version = pads.version + 1, expires_at = excluded.expires_at,
              view_count = CASE WHEN pads.burn_after_read <> excluded.burn_after_read THEN 0 ELSE pads.view_count END,
              burn_after_read = excluded.burn_after_read, updated_at = excluded.updated_at
            WHERE (pads.auth_hash = ? OR pads.auth_hash = '') AND (? IS NULL OR pads.version = ?)
            RETURNING version`,
      args: [slug, encryptedContent, newHash, newHash, expiresAt ?? null, Number(!!burnAfterRead), now, now,
        expectedVersion ?? 0, slug, proof, expectedVersion ?? null, expectedVersion ?? null],
    },
  ], 'write');
  const saved = write.rows[0];
  if (saved) return { success: true, version: Number(saved.version) };
  if (previous.rows[0]?.auth_hash && previous.rows[0].auth_hash !== proof) throw new Error('AUTH_FAILED');
  throw new Error('CONCURRENCY_CONFLICT');
}

export async function deletePad(slug: string, authProof: string) {
  const db = await database();
  const [deleted, remaining] = await db.batch([
    { sql: "DELETE FROM pads WHERE slug = ? AND (auth_hash = ? OR auth_hash = '')", args: [slug, hashProof(authProof)] },
    { sql: 'SELECT 1 FROM pads WHERE slug = ?', args: [slug] },
  ], 'write');
  if (remaining.rows.length) throw new Error('AUTH_FAILED');
  return deleted.rowsAffected === 1;
}
