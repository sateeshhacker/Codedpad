import { NextRequest, NextResponse } from 'next/server';
import { getPad, getPadVersion, getSyncPad, savePad, deletePad } from '@/lib/db';
import { broadcastPadUpdate } from '@/lib/syncEvents';

export const dynamic = 'force-dynamic';

// Next otherwise delegates HEAD to GET, which would consume a one-time pad.
export async function HEAD(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug?.trim().toLowerCase();
  const status = slug && /^[a-z0-9_-]{2,64}$/.test(slug) ? 200 : 400;
  return new Response(null, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const slug = (await params).slug?.trim().toLowerCase();
    if (!slug || !/^[a-zA-Z0-9_-]{2,64}$/.test(slug)) {
      return NextResponse.json({ error: 'Invalid pad identifier' }, { status: 400 });
    }

    const options = { headers: { 'Cache-Control': 'private, no-store' } };
    const { searchParams } = new URL(request.url);
    const versionOnly = searchParams.get('versionOnly') === '1';

    if (versionOnly) {
      const meta = await getPadVersion(slug);
      return NextResponse.json(meta ? { exists: true, slug, version: meta.version, burnAfterRead: meta.burn_after_read === 1, updatedAt: meta.updated_at } : { exists: false, slug }, options);
    }
    const syncing = searchParams.get('sync') === '1';
    const pad = syncing ? await getSyncPad(slug) : await getPad(slug);
    if (syncing && pad?.burn_after_read === 1) {
      return NextResponse.json({ error: 'Open the pad to read its one-time content.' }, { status: 409 });
    }
    if (!pad) {
      return NextResponse.json({
        exists: false,
        slug,
      }, options);
    }

    return NextResponse.json({
      exists: true,
      slug: pad.slug,
      encryptedContent: pad.encrypted_content,
      version: pad.version,
      expiresAt: pad.expires_at,
      burnAfterRead: pad.burn_after_read === 1,
      viewCount: pad.view_count,
      updatedAt: pad.updated_at,
    }, options);
  } catch (error: any) {
    console.error('API GET /pad error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const slug = (await params).slug?.trim().toLowerCase();
    if (!slug || !/^[a-zA-Z0-9_-]{2,64}$/.test(slug)) {
      return NextResponse.json({ error: 'Invalid pad identifier' }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Expected a JSON object' }, { status: 400 });
    const { encryptedContent, authProof, nextAuthProof, expectedVersion, expiresAt, burnAfterRead } = body;

    if (!encryptedContent || typeof encryptedContent !== 'string') {
      return NextResponse.json({ error: 'Missing encrypted content' }, { status: 400 });
    }

    if (!authProof || typeof authProof !== 'string') {
      return NextResponse.json({ error: 'Missing authorization proof' }, { status: 400 });
    }

    if ((expectedVersion !== undefined && (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0)) ||
        (nextAuthProof !== undefined && (typeof nextAuthProof !== 'string' || !nextAuthProof)) ||
        (expiresAt != null && (!Number.isSafeInteger(expiresAt) || expiresAt < 0)) ||
        (burnAfterRead !== undefined && typeof burnAfterRead !== 'boolean')) {
      return NextResponse.json({ error: 'Invalid pad settings or version' }, { status: 400 });
    }
    const result = await savePad({
      slug,
      encryptedContent,
      authProof,
      nextAuthProof,
      expectedVersion,
      expiresAt: expiresAt ? Number(expiresAt) : null,
      burnAfterRead: Boolean(burnAfterRead),
    });

    // Broadcast real-time update event to all connected devices/tabs
    broadcastPadUpdate(slug, result.version, burnAfterRead === true);

    return NextResponse.json({
      success: true,
      version: result.version,
      slug,
    });
  } catch (error: any) {
    console.error('API POST /pad error:', error);
    if (error.message?.includes('CONCURRENCY_CONFLICT')) {
      return NextResponse.json(
        { error: 'Conflict: This pad was updated by another session or device. Please sync before saving.' },
        { status: 409 }
      );
    }
    if (error.message?.includes('AUTH_FAILED')) {
      return NextResponse.json(
        { error: 'Unauthorized: Incorrect passphrase for this pad.' },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: 'Failed to save pad' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const slug = (await params).slug?.trim().toLowerCase();
    if (!slug || !/^[a-z0-9_-]{2,64}$/.test(slug)) {
      return NextResponse.json({ error: 'Invalid pad identifier' }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Expected a JSON object' }, { status: 400 });
    const { authProof } = body;

    if (!authProof || typeof authProof !== 'string') {
      return NextResponse.json({ error: 'Missing deletion authorization proof' }, { status: 400 });
    }

    const deleted = await deletePad(slug, authProof);
    if (!deleted) {
      return NextResponse.json({ error: 'Pad not found' }, { status: 404 });
    }

    broadcastPadUpdate(slug, 0);
    return NextResponse.json({ success: true, message: 'Pad securely deleted' });
  } catch (error: any) {
    console.error('API DELETE /pad error:', error);
    if (error.message === 'AUTH_FAILED') return NextResponse.json({ error: 'Incorrect passphrase' }, { status: 403 });
    return NextResponse.json({ error: 'Failed to delete pad' }, { status: 500 });
  }
}
