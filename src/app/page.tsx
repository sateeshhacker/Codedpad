'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Check, FileCode2, LockKeyhole, Shuffle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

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
    <div className="codedpad-home">
      <header className="home-header">
        <div className="home-header-inner">
          <Link className="brand" href="/" aria-label="Codedpad home">
            <span className="brand-mark" aria-hidden="true"><FileCode2 size={17} /></span>
            <span>Codedpad</span>
          </Link>
          <div className="header-note"><LockKeyhole size={14} aria-hidden="true" /> Private by design</div>
        </div>
      </header>
      <main className="home-main">
        <section className="hero-grid">
          <div className="hero-copy">
            <p className="hero-kicker"><span className="signal-dot" aria-hidden="true" /> Your private workspace</p>
            <h1>Think clearly.<br /><span>Keep it yours.</span></h1>
            <p className="hero-lede">A fast, encrypted pad for code, notes and the ideas you are not ready to share.</p>
            <form className="pad-launcher"
          onSubmit={event => {
            event.preventDefault();
            router.push('/' + slug.toLowerCase());
          }}>
              <label htmlFor="pad-name">Open a pad</label>
              <div className="launcher-row">
                <div className="slug-input">
                  <span aria-hidden="true">/</span>
                  <input id="pad-name" required minLength={2} maxLength={64} pattern="[a-zA-Z0-9_\-]+" title="Use 2–64 letters, numbers, hyphens or underscores." aria-describedby="pad-hint" autoCapitalize="none" autoComplete="off" spellCheck={false} value={slug} onChange={event => setSlug(event.target.value)} />
                  <button type="button" aria-label="Generate a random pad name" title="Generate a random pad name" onClick={() => setSlug(randomName())}><Shuffle size={16} /></button>
                </div>
                <button className="launch-button">Enter pad <ArrowRight size={16} aria-hidden="true" /></button>
              </div>
              <p id="pad-hint">2–64 letters, numbers, hyphens or underscores</p>
            </form>
            <div className="hero-proof"><Check size={14} aria-hidden="true" /> Encrypted in your browser before it leaves</div>
          </div>
          <div className="hero-visual" aria-label="A preview of a Codedpad workspace">
            <div className="visual-topline"><span>codedpad / ideas</span><span className="visual-live"><i aria-hidden="true" /> ready</span></div>
            <div className="visual-body">
              <div className="visual-sidebar"><span className="sidebar-active">01&nbsp; scratch.md</span><span>02&nbsp; api-notes.ts</span><span>03&nbsp; later.txt</span></div>
              <div className="visual-editor"><div className="code-line"><b>01</b><span className="code-muted"># </span><span className="code-bright">Things worth keeping</span></div><div className="code-line"><b>02</b></div><div className="code-line"><b>03</b><span className="code-muted">- </span><span>ship the small version</span></div><div className="code-line"><b>04</b><span className="code-muted">- </span><span>ask better questions</span></div><div className="code-line"><b>05</b><span className="code-muted">- </span><span className="code-accent">keep the source close</span></div><div className="code-line"><b>06</b></div><span className="cursor" aria-hidden="true" /></div>
            </div>
            <div className="visual-footer"><span>markdown</span><span>saved locally</span><span>line 05, col 22</span></div>
            </div>
        </section>
        <section className="home-notes" aria-label="Codedpad features">
          <div><span className="feature-index">01</span><h2>Start anywhere</h2><p>Choose a name and you have a quiet place to think.</p></div>
          <div><span className="feature-index">02</span><h2>Stay in control</h2><p>Your password unlocks the pad. The server never sees your notes.</p></div>
          <div><span className="feature-index">03</span><h2>Leave a trace</h2><p>Share a link when it is ready, or let a pad disappear on its own.</p></div>
        </section>
      </main>
      <footer className="home-footer">
        <span>Made for the unfinished thought</span>
        <button type="button" onClick={clearLocalData}>Clear local data</button>
        <p role="status">{resetStatus}</p>
      </footer>
    </div>
  );
}
