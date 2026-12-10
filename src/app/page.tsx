'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, FileCode2, Shuffle } from 'lucide-react';
import { useRouter } from 'next/navigation';

function randomName() {
  return 'pad-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export default function HomePage() {
  const router = useRouter();
  const [slug, setSlug] = useState('');
  const [resetStatus, setResetStatus] = useState('');
  useEffect(() => setSlug(randomName()), []);

  function clearLocalData() {
    try {
      for (const storage of [localStorage, sessionStorage]) {
        for (const key of Object.keys(storage)) {
          if (key.startsWith('codedpad_')) storage.removeItem(key);
        }
      }
      setResetStatus('Codedpad settings and session data cleared on this device.');
    } catch {
      setResetStatus('Your browser blocked access to local storage.');
    }
  }

  return (
    <div className="min-h-screen bg-[#101112] text-[#fafafa]">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-6 py-5 font-semibold">
          <FileCode2 aria-hidden="true" className="text-[#ff777b]" /> Codedpad
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-6 pb-16 pt-16 sm:pt-24">
        <h1 className="max-w-xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">A scratchpad for code and notes.</h1>
        <p className="mt-5 max-w-lg leading-relaxed text-zinc-300">Open a pad by name, or start with a fresh one. Set a password when you’re ready to save.</p>
        <form className="mt-10 max-w-2xl rounded-2xl border border-white/15 bg-[#191a1c] p-5 sm:p-7"
          onSubmit={event => {
            event.preventDefault();
            router.push('/' + slug.toLowerCase());
          }}>
          <label htmlFor="pad-name" className="block text-sm font-semibold">Pad name</label>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <div className="flex min-w-0 flex-1 items-center rounded-lg border border-zinc-600 bg-[#101112] focus-within:border-zinc-200">
              <input id="pad-name" className="min-w-0 flex-1 bg-transparent px-3 py-3 font-mono text-sm" required minLength={2} maxLength={64} pattern="[a-zA-Z0-9_\-]+" title="Use 2–64 letters, numbers, hyphens or underscores." aria-describedby="pad-hint" autoCapitalize="none" autoComplete="off" spellCheck={false} value={slug} onChange={event => setSlug(event.target.value)} />
              <button type="button" aria-label="Generate a random pad name" title="Generate a random pad name" className="p-3 text-zinc-300 hover:text-white" onClick={() => setSlug(randomName())}><Shuffle size={18} /></button>
            </div>
            <button className="flex items-center justify-center gap-3 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-black hover:bg-zinc-200">Open pad <ArrowRight size={16} /></button>
          </div>
          <p id="pad-hint" className="mt-3 text-sm leading-relaxed text-zinc-400">Use 2–64 letters, numbers, hyphens or underscores. Keep this name to return to your pad.</p>
        </form>
        <div className="mt-12 grid max-w-2xl gap-6 border-t border-white/10 pt-6 text-sm leading-relaxed sm:grid-cols-2">
          <section><h2 className="font-semibold">Password protection</h2><p className="mt-1 text-zinc-400">Saved notes are encrypted in your browser. Keep your password somewhere safe.</p></section>
          <section><h2 className="font-semibold">Sharing and expiry</h2><p className="mt-1 text-zinc-400">Share the pad link or QR code. Choose when the pad expires in settings.</p></section>
        </div>
      </main>
      <footer className="mx-auto max-w-4xl px-6 pb-8 text-sm text-zinc-400">
        <button type="button" className="underline underline-offset-4 hover:text-white" onClick={clearLocalData}>Clear local Codedpad data</button>
        <p role="status">{resetStatus}</p>
      </footer>
    </div>
  );
}
