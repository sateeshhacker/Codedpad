'use client';

import ModalFrame from './ModalFrame';
import Image from 'next/image';
import React, { useState, useEffect } from 'react';

import { Share2, Copy, Check, Download, FileText, Lock, X } from 'lucide-react';
import { PadTab } from '@/lib/crypto';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  slug: string;
  tabs: PadTab[];
  rawEncryptedJson?: string;
}

export default function ShareModal({
  isOpen,
  onClose,
  slug,
  tabs,
  rawEncryptedJson,
}: ShareModalProps) {
  const [copyStatus, setCopyStatus] = useState('');
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');

  const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}/${slug}` : `/${slug}`;

  useEffect(() => {
    setCopyStatus('');
    setQrCodeUrl('');
    let active = true;
    if (isOpen) {
      import('qrcode')
        .then(({ toDataURL }) => toDataURL(fullUrl, { width: 220, margin: 4 }))
        .then(url => { if (active) setQrCodeUrl(url); })
        .catch(() => { if (active) setQrCodeUrl('unavailable'); });
    }
    return () => { active = false; };
  }, [isOpen, fullUrl]);

  if (!isOpen) return null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopyStatus('Link copied.');
    } catch {
      setCopyStatus('Select the link above and copy it manually.');
    }
  };

  const handleDownloadPlaintext = () => {
    const combined = tabs.map((t) => `=== ${t.title} (${t.language}) ===\n\n${t.content}`).join('\n\n\n');
    const blob = new Blob([combined], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-notes.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadEncrypted = () => {
    if (!rawEncryptedJson) return;
    const blob = new Blob([rawEncryptedJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-backup.codedpad.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <ModalFrame titleId="share-title" onClose={onClose}>
      <div className="w-full max-w-md bg-[#0e0e10] border border-[#242428] rounded-3xl shadow-2xl p-5 sm:p-7 relative max-h-[90dvh] overflow-y-auto">
        <button
          aria-label="Close share dialog"
          onClick={onClose}
          className="absolute top-5 right-5 p-1.5 text-[#71717a] hover:text-white rounded-full hover:bg-[#18181b] border border-[#242428] transition"
        >
          <X className="w-3.5 h-3.5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-[#18181b] border border-[#242428] text-[#d71921] flex items-center justify-center shrink-0">
            <Share2 className="w-4 h-4" />
          </div>
          <div>
            <h2 id="share-title" className="text-base sm:text-lg font-headline font-bold text-white uppercase tracking-tight">
              Share &amp; Export
            </h2>
            <p className="text-xs text-[#a1a1aa] font-mono leading-relaxed">
              Open instantly on mobile via QR or export an encrypted backup
            </p>
          </div>
        </div>

        {/* QR Code Container */}
        <div className="flex flex-col items-center justify-center my-4 p-5 bg-black rounded-2xl border border-[#242428]">
          {qrCodeUrl && qrCodeUrl !== 'unavailable' ? (
            <Image unoptimized width={220} height={220} src={qrCodeUrl} alt="Pad QR Code" className="w-44 h-44 rounded-xl bg-white p-2 shadow-sm" />
          ) : (
            <div className="w-44 h-44 flex items-center justify-center text-xs font-mono text-[#71717a]">
              {qrCodeUrl === 'unavailable' ? 'QR unavailable. Use the link below.' : 'Generating QR...'}
            </div>
          )}
          <span className="text-[11px] font-mono text-[#71717a] mt-2.5">
            Scan with phone camera to open on mobile
          </span>
        </div>

        {/* URL Input */}
        <div className="flex items-center gap-2 mb-4 bg-black border border-[#242428] rounded-2xl p-1.5 focus-within:border-white transition-colors">
          <input
            aria-label="Pad link"
            type="text"
            readOnly
            value={fullUrl}
            className="min-w-0 flex-1 px-3 py-1.5 text-xs bg-transparent border-none font-mono text-[#e4e4e7] outline-none select-all"
          />
          <button
            onClick={handleCopyLink}
            className="px-4 py-2 text-xs font-mono font-bold uppercase tracking-wider bg-white hover:bg-[#d71921] text-black hover:text-white rounded-full flex items-center gap-1.5 transition shrink-0 shadow-none"
          >
            {copyStatus === 'Link copied.' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copyStatus === 'Link copied.' ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <p role="status" className="text-xs mb-2 text-zinc-300">{copyStatus}</p>
        <div className="space-y-2 pt-2 border-t border-[#242428] font-mono">
          <button
            onClick={handleDownloadPlaintext}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[#242428] hover:border-[#38383e] hover:bg-[#131315] text-xs text-[#e4e4e7] transition"
          >
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#d71921]" />
              <span>Download Text File (.md)</span>
            </div>
            <Download className="w-3.5 h-3.5 text-[#71717a]" />
          </button>

          {rawEncryptedJson && (
            <button
              onClick={handleDownloadEncrypted}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[#242428] hover:border-[#38383e] hover:bg-[#131315] text-xs text-[#e4e4e7] transition"
            >
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#d71921]" />
                <span>Download Backup File (.json)</span>
              </div>
              <Download className="w-3.5 h-3.5 text-[#71717a]" />
            </button>
          )}
        </div>
      </div>
    </ModalFrame>
  );
}
