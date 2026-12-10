'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo, useDeferredValue } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import dynamic from 'next/dynamic';
const CodeEditor = dynamic(() => import('@/components/CodeEditor'), { ssr: false });
const MarkdownPreview = dynamic(() => import('@/components/MarkdownPreview'));
import PasswordModal from '@/components/PasswordModal';
import SettingsModal from '@/components/SettingsModal';
import ShareModal from '@/components/ShareModal';
import {
  PadTab,
  decryptPad,
  encryptPad,
  computeAuthProof,
  DecryptedPadData,
} from '@/lib/crypto';
import {
  Lock,
  RefreshCw,
  Clock,
} from 'lucide-react';

const MAX_PAD_CHARS = 500000;

const DEFAULT_INITIAL_TABS: PadTab[] = [
  {
    id: 'tab-1',
    title: 'note.txt',
    language: 'text',
    content: '',
  },
];

export default function PadPage() {
  const params = useParams();
  const slug = (params.slug as string)?.toLowerCase();
  return <PadSession key={slug} slug={slug} />;
}

function PadSession({ slug }: { slug: string }) {
  const router = useRouter();

  // Loading & Network State
  const [loading, setLoading] = useState(true);
  const [padExists, setPadExists] = useState(false);
  const [rawEncryptedJson, setRawEncryptedJson] = useState<string>('');
  const [version, setVersion] = useState(1);
  const [burnAfterRead, setBurnAfterRead] = useState(false);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);

  // Pad Session State
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [password, setPassword] = useState<string>('');
  const [decoyPassword, setDecoyPassword] = useState<string>('');
  const [decoyContent, setDecoyContent] = useState<string>('');
  const [isDecoyActive, setIsDecoyActive] = useState(false);

  // Content State
  const [tabs, setTabs] = useState<PadTab[]>(DEFAULT_INITIAL_TABS);
  const [lastSavedTabs, setLastSavedTabs] = useState<PadTab[]>(DEFAULT_INITIAL_TABS);
  const [activeTabId, setActiveTabId] = useState<string>('tab-1');
  const [settingsRevision, setSettingsRevision] = useState(0);
  const [savedSettingsRevision, setSavedSettingsRevision] = useState(0);
  const hasUnsavedChanges = tabs !== lastSavedTabs || settingsRevision !== savedSettingsRevision;
  const savingRef = useRef(false);
  const [saveError, setSaveError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const initialRead = useRef<Promise<{
    exists: boolean; encryptedContent: string; version: number; burnAfterRead: boolean; expiresAt: number | null;
  }> | null>(null);
  const [consumed, setConsumed] = useState(false);

  // Auto-Save State
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(true);
  const [autoSaveMode, setAutoSaveMode] = useState<'smart' | 'interval'>('smart');
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const firstUnsavedChangeTimeRef = useRef<number | null>(null);

  // UI state
  const [isDark, setIsDark] = useState(true);
  const [isSplitView, setIsSplitView] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [remoteUpdateAvailable, setRemoteUpdateAvailable] = useState<number | null>(null);

  // Modals
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [showPasswordSetupModal, setShowPasswordSetupModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);

  // Ephemeral TTL in minutes
  const [expiresInMinutes, setExpiresInMinutes] = useState<number | null>(null);

  // Active Tab
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  // Ref to hold latest state for callbacks
  const snapshot = {
    version, password, hasUnsavedChanges, isUnlocked, tabs, activeTabId,
    decoyPassword, decoyContent, slug, padExists, expiresAt, settingsRevision,
    rawEncryptedJson, isDecoyActive, consumed, burnAfterRead,
  };
  const stateRef = useRef(snapshot);
  React.useLayoutEffect(() => { stateRef.current = snapshot; });
  const savedProtection = useRef({ burnAfterRead: false, expiresAt: null as number | null });
  // Synchronize Dark / Light Theme with document.documentElement and localStorage
  useEffect(() => {
    let dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    try {
      const savedTheme = localStorage.getItem('codedpad_theme');
      if (savedTheme) dark = savedTheme === 'dark';
      const autoSave = localStorage.getItem('codedpad_autosave');
      if (autoSave !== null) setAutoSaveEnabled(autoSave === 'true');
    } catch { /* Storage is optional in private sessions. */ }
    setIsDark(dark);
    document.documentElement.classList.toggle('dark', dark);
  }, []);

  const handleToggleTheme = () => {
    const dark = !isDark;
    setIsDark(dark);
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('codedpad_theme', dark ? 'dark' : 'light'); } catch {}
  };

  const handleAutoSaveToggle = (enabled: boolean) => {
    setAutoSaveEnabled(enabled);
    try { localStorage.setItem('codedpad_autosave', String(enabled)); } catch {}
  };

  // Fetch Pad on mount
  useEffect(() => {
    if (!slug) return;

    let mounted = true;
    async function fetchPad() {
      setLoading(true);
      try {
        initialRead.current ??= fetch(`/api/pad/${slug}`, { cache: 'no-store' }).then(response => {
          if (!response.ok) {
            throw new Error(response.status === 400 ? 'This pad address is invalid.' : 'Could not load this pad. Check your connection and retry.');
          }
          return response.json();
        });
        const data = await initialRead.current;
        if (!mounted || !data) return;
        if (data.exists) {
          setPadExists(true);
          setRawEncryptedJson(data.encryptedContent);
          setVersion(data.version);
          savedProtection.current = { burnAfterRead: Boolean(data.burnAfterRead), expiresAt: data.expiresAt };
          setBurnAfterRead(Boolean(data.burnAfterRead));
          setExpiresAt(data.expiresAt);
          setConsumed(Boolean(data.burnAfterRead));
          setIsUnlocked(false);
          setShowUnlockModal(true);
        } else {
          // Brand new pad
          setPadExists(false);
          setIsUnlocked(true);
          setTabs(DEFAULT_INITIAL_TABS);
          setLastSavedTabs(DEFAULT_INITIAL_TABS);
        }
      } catch (err) {
        if (mounted) setLoadError(err instanceof Error ? err.message : 'Unable to load this pad.');
      } finally {
        if (mounted) setLoading(false);
      }
    }

    fetchPad();
    return () => { mounted = false; };
  }, [slug, attempt]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedChanges]);

  // Unlock existing pad
  const handleUnlock = async (pwd: string): Promise<boolean> => {
    if (!rawEncryptedJson) return false;

    const result = await decryptPad(rawEncryptedJson, pwd, slug);
    if (!result.success || !result.data) {
      return false;
    }

    setPassword(pwd);
    setTabs(result.data.tabs);
    setLastSavedTabs(result.data.tabs);
    setActiveTabId(result.data.tabs.find(t => t.id === result.data?.activeTabId)?.id ?? result.data.tabs[0]?.id);
    setIsUnlocked(true);
    setIsDecoyActive(Boolean(result.isDecoy));
    setShowUnlockModal(false);

    if (consumed) {
      setStatusMessage('Warning: Burn-after-reading active! Note destroyed on server.');
    } else {
      setStatusMessage('Pad unlocked & decrypted successfully');
    }
    setTimeout(() => setStatusMessage(null), 4000);

    return true;
  };

  // Perform background sync when a remote update is detected
  const performRemoteSync = useCallback(async (incomingVersion?: number, discard = false) => {
    const before = stateRef.current;
    if (savingRef.current || !before.isUnlocked) return;
    try {
      const res = await fetch(`/api/pad/${slug}${discard ? '' : '?sync=1'}`, { cache: 'no-store' });
      if (res.status === 409 && incomingVersion) setRemoteUpdateAvailable(incomingVersion);
      if (!res.ok) return;
      const data = await res.json();
      if (!data.exists) return;
      if (!discard && data.burnAfterRead) { setRemoteUpdateAvailable(data.version); return; }

      const currentPwd = stateRef.current.password;
      if (!currentPwd) return;

      const result = await decryptPad(data.encryptedContent, currentPwd, slug);
      const latest = stateRef.current;
      if (data.version <= latest.version || savingRef.current || !latest.isUnlocked) return;
      if (latest.tabs !== before.tabs || latest.settingsRevision !== before.settingsRevision || (latest.hasUnsavedChanges && !discard)) {
        setRemoteUpdateAvailable(data.version);
        return;
      }
      if (result.success && result.data) {
        setExpiresAt(data.expiresAt);
        setExpiresInMinutes(null);
        setBurnAfterRead(Boolean(data.burnAfterRead));
        setConsumed(Boolean(data.burnAfterRead));
        setDecoyPassword('');
        setDecoyContent('');
        savedProtection.current = { burnAfterRead: Boolean(data.burnAfterRead), expiresAt: data.expiresAt };
        setSavedSettingsRevision(latest.settingsRevision);
        setSaveError('');
        setTabs(result.data.tabs);
        setLastSavedTabs(result.data.tabs);
        setActiveTabId(result.data.tabs.find(t => t.id === latest.activeTabId)?.id ?? result.data.tabs[0]?.id);
        setVersion(data.version);
        setRawEncryptedJson(data.encryptedContent);
        setRemoteUpdateAvailable(null);

        setStatusMessage('Real-time sync completed');
        setTimeout(() => setStatusMessage(null), 4000);
      } else {
        setSaveError('Could not unlock the newer version. Export any local edits before reopening this pad.');
      }
    } catch (err) {
      console.error('Remote sync error:', err);
    }
  }, [slug]);

  // Real-Time Synchronization Listener (Server-Sent Events + Polling Fallback)
  useEffect(() => {
    if (!slug || !isUnlocked || !padExists || consumed) return;

    let listening = true;
    function handleNotice(info: { version?: number; exists?: boolean; burnAfterRead?: boolean }) {
      const current = stateRef.current;
      if (!listening || !current.isUnlocked || savingRef.current) return;
      if (info.exists === false || info.version === 0) {
        setConsumed(true);
        setSaveError('This pad was deleted or expired. Export your open files to keep a copy.');
        return;
      }
      if (!info.version || info.version <= current.version) return;
      if (current.hasUnsavedChanges || info.burnAfterRead) setRemoteUpdateAvailable(info.version);
      else void performRemoteSync(info.version);
    }

    let eventSource: EventSource | null = null;
    let pollInterval: NodeJS.Timeout | null = null;

    try {
      eventSource = new EventSource(`/api/pad/${slug}/events`);

      eventSource.addEventListener('pad_update', (e: MessageEvent) => {
        try {
          const payload = JSON.parse(e.data);
          handleNotice(payload);
        } catch (err) {
          console.error('Failed to parse SSE pad_update:', err);
        }
      });
    } catch (err) {
      console.error('EventSource initialization failed:', err);
    }

    // Polling fallback every 4 seconds
    let lastPoll = 0;
    pollInterval = setInterval(async () => {
      if (document.hidden || !stateRef.current.isUnlocked) return;
      if (eventSource?.readyState === EventSource.OPEN && Date.now() - lastPoll < 30000) return;
      lastPoll = Date.now();
      try {
        const res = await fetch(`/api/pad/${slug}?versionOnly=1`);
        if (res.ok) {
          const info = await res.json();
          handleNotice(info);
        }
      } catch {
        // Network silent catch
      }
    }, 4000);

    return () => {
      listening = false;
      if (eventSource) {
        eventSource.close();
      }
      if (pollInterval) {
        clearInterval(pollInterval);
      }
    };
  }, [slug, performRemoteSync, isUnlocked, padExists, consumed]);

  // Save Pad handler
  const handleSave = useCallback(async (isSilent = false, newPassword?: string) => {
    const current = stateRef.current;
    if (savingRef.current || !current.isUnlocked) return false;
    if (current.consumed || current.isDecoyActive) {
      setSaveError('This session is read-only. Export your notes to keep a copy.');
      return false;
    }
    const encryptionPassword = newPassword ?? current.password;
    if (!encryptionPassword) {
      if (!isSilent) {
        setShowPasswordSetupModal(true);
      }
      return;
    }

    savingRef.current = true;
    setSaveError('');
    setSaving(true);

    try {
      // Build decoy payload if configured
      let decoyPayload: DecryptedPadData | undefined = undefined;
      if (current.decoyPassword && current.decoyPassword === encryptionPassword) {
        throw new Error('Choose different passwords for the pad and the decoy.');
      }
      if (current.decoyContent && !current.decoyPassword) {
        throw new Error('Set a decoy password to save the decoy note.');
      }
      if (current.decoyPassword) {
        decoyPayload = {
          tabs: [
            {
              id: 'decoy-1',
              title: 'general.txt',
              language: 'text',
              content: current.decoyContent,
            },
          ],
        };
      }

      // Check text limit (500,000 characters)
      const totalChars = current.tabs.reduce((acc, tab) => acc + (tab.content?.length || 0), 0);
      if (totalChars > MAX_PAD_CHARS) {
        throw new Error('Pad limit reached (500,000 characters maximum).');
      }

      // 1. Client-Side Encryption
      let encryptedPackage = await encryptPad({
        data: {
          tabs: current.tabs,
          activeTabId: current.activeTabId,
        },
        primaryPassword: encryptionPassword,
        decoyPassword: current.decoyPassword || undefined,
        decoyData: decoyPayload,
        slug: current.slug,
      });

      // 2. Compute Authorization Proof
      if (!decoyPayload && current.rawEncryptedJson) {
        const previousSlot = JSON.parse(current.rawEncryptedJson).slotB;
        if (previousSlot) encryptedPackage = JSON.stringify({ ...JSON.parse(encryptedPackage), slotB: previousSlot });
      }
      const authProof = await computeAuthProof(current.password || encryptionPassword, current.slug);
      const nextAuthProof = current.password && newPassword ? await computeAuthProof(newPassword, current.slug) : undefined;

      // 3. Transmit to server
      const res = await fetch(`/api/pad/${current.slug}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          encryptedContent: encryptedPackage,
          authProof,
          nextAuthProof,
          expectedVersion: current.padExists ? current.version : 0,
          expiresAt: current.expiresAt,
          burnAfterRead: current.burnAfterRead,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Save failed');
      }

      const responseData = await res.json();
      setPadExists(true);
      setRawEncryptedJson(encryptedPackage);
      setVersion(responseData.version);
      savedProtection.current = { burnAfterRead: current.burnAfterRead, expiresAt: current.expiresAt };
      setLastSavedTabs(current.tabs);
      setSavedSettingsRevision(current.settingsRevision);
      setPassword(encryptionPassword);
      setRemoteUpdateAvailable(null);
      firstUnsavedChangeTimeRef.current = null;

      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastSavedTime(timeStr);

      if (!isSilent) {
        setStatusMessage('Saved');
        setTimeout(() => setStatusMessage(null), 3000);
      }
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to save pad.';
      setSaveError(message);
      if (newPassword) throw new Error(message);
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, []);

  // Smart Auto-Save Mechanism
  useEffect(() => {
    if (!autoSaveEnabled || !password || !isUnlocked || !hasUnsavedChanges || saving || saveError || consumed || isDecoyActive || remoteUpdateAvailable) {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      return;
    }

    if (!firstUnsavedChangeTimeRef.current) {
      firstUnsavedChangeTimeRef.current = Date.now();
    }

    const remaining = Math.max(0, firstUnsavedChangeTimeRef.current + 30000 - Date.now());
    const delay = autoSaveMode === 'smart' ? Math.min(2500, remaining) : remaining;
    autoSaveTimerRef.current = setTimeout(() => { void handleSave(true); }, delay);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [tabs, settingsRevision, hasUnsavedChanges, autoSaveEnabled, autoSaveMode, password, isUnlocked, saving, saveError, consumed, isDecoyActive, remoteUpdateAvailable, handleSave]);

  // Save on tab blur or window minimize
  useEffect(() => {
    const handleBlur = () => {
      if (
        autoSaveEnabled && !remoteUpdateAvailable && !saveError && !consumed && !isDecoyActive &&
        stateRef.current.hasUnsavedChanges &&
        stateRef.current.password &&
        stateRef.current.isUnlocked
      ) {
        handleSave(true);
      }
    };

    window.addEventListener('blur', handleBlur);
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        handleBlur();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [autoSaveEnabled, handleSave, remoteUpdateAvailable, saveError, consumed, isDecoyActive]);

  // Initial Password Set
  const handlePasswordSet = async (newPassword: string): Promise<boolean> => {
    const saved = await handleSave(false, newPassword);
    if (saved) setShowPasswordSetupModal(false);
    return Boolean(saved);
  };

  // Lock Pad Session
  const handleLock = useCallback(() => {
    if (savingRef.current) return;
    if (!password || !rawEncryptedJson) { setShowPasswordSetupModal(true); return; }
    if (hasUnsavedChanges && !window.confirm('Discard unsaved changes and lock this pad?')) return;
    setTabs(DEFAULT_INITIAL_TABS);
    setLastSavedTabs(DEFAULT_INITIAL_TABS);
    setDecoyPassword('');
    setDecoyContent('');
    setSettingsRevision(savedSettingsRevision);
    setBurnAfterRead(savedProtection.current.burnAfterRead);
    setExpiresAt(savedProtection.current.expiresAt);
    setExpiresInMinutes(null);
    setSaveError('');
    setRemoteUpdateAvailable(null);
    setActiveTabId('tab-1');
    setPassword('');
    setIsUnlocked(false);
    setShowUnlockModal(true);
  }, [password, rawEncryptedJson, hasUnsavedChanges, savedSettingsRevision]);

  // Logout and Exit
  const handleLogout = () => {
    if (savingRef.current || (hasUnsavedChanges && !window.confirm('Leave this pad and discard unsaved changes?'))) return;
    setPassword('');
    setIsUnlocked(false);
    try {
      sessionStorage.removeItem(`codedpad_pwd_${slug}`);
      sessionStorage.removeItem(`codedpad_burn_${slug}`);
    } catch {}
    router.push('/');
  };

  // Keyboard Shortcuts: Ctrl+S / Cmd+S to save, Ctrl+L to lock
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (isUnlocked) {
          handleSave(false);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (isUnlocked) {
          handleLock();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isUnlocked, handleSave, handleLock]);

  // Tab Operations
  const handleAddTab = () => {
    const newId = crypto.randomUUID();
    const newTab: PadTab = {
      id: newId,
      title: `file-${tabs.length + 1}.txt`,
      language: 'text',
      content: '',
    };
    setTabs([...tabs, newTab]);
    setActiveTabId(newId);
  };

  const handleCloseTab = (id: string) => {
    if (tabs.length <= 1) return;
    if (tabs.find(t => t.id === id)?.content && !window.confirm('Delete this file from the pad?')) return;
    const filtered = tabs.filter((t) => t.id !== id);
    setTabs(filtered);
    if (activeTabId === id) {
      setActiveTabId(filtered[0].id);
    }
  };

  const handleRenameTab = (id: string, newTitle: string) => {
    setTabs(tabs.map((t) => (t.id === id ? { ...t, title: newTitle } : t)));
  };

  const handleChangeLanguage = (id: string, lang: string) => {
    setTabs(tabs.map((t) => (t.id === id ? { ...t, language: lang } : t)));
  };

  const handleContentChange = useCallback((val: string) => {
    setTabs(previous => previous.map(t => t.id === activeTabId && t.content !== val ? { ...t, content: val } : t));
  }, [activeTabId]);
  const handleCursorChange = useCallback((line: number, col: number) => {
    setCursorPos(previous => previous.line === line && previous.col === col ? previous : { line, col });
  }, []);

  // Statistics
  const currentContent = activeTab?.content || '';
  const previewContent = useDeferredValue(currentContent);
  const wordCount = useMemo(() => previewContent.match(/\S+/g)?.length ?? 0, [previewContent]);
  const charCount = currentContent.length;
  const lineCount = useMemo(() => previewContent.split('\n').length, [previewContent]);

  return (
    <div
      className={`workbench h-[100dvh] min-h-[100dvh] w-full flex flex-col overflow-hidden font-sans transition-colors ${
        isDark ? 'dark bg-[#121214] text-[#f8fafc]' : 'bg-neutral-50 text-[#0f172a]'
      }`}
    >
      {/* Top Navigation */}
      <Navbar
        slug={slug}
        tabs={tabs}
        activeTabId={activeTabId}
        onSelectTab={setActiveTabId}
        onAddTab={handleAddTab}
        onCloseTab={handleCloseTab}
        onRenameTab={handleRenameTab}
        onChangeLanguage={handleChangeLanguage}
        isUnlocked={isUnlocked}
        hasUnsavedChanges={hasUnsavedChanges}
        onSave={() => handleSave(false)}
        onLock={handleLock}
        onLogout={handleLogout}
        onOpenSettings={() => setShowSettingsModal(true)}
        onOpenShare={() => setShowShareModal(true)}
        onOpenPasswordModal={() => setShowPasswordSetupModal(true)}
        isSplitView={isSplitView}
        onToggleSplitView={() => setIsSplitView(!isSplitView)}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        isDecoyActive={isDecoyActive}
        hasPassword={Boolean(password)}
        saving={saving}
        lastSavedTime={lastSavedTime}
        autoSaveEnabled={autoSaveEnabled}
      />

      {/* Real-time Update Notification Bar */}
      {remoteUpdateAvailable && (
        <div className="bg-amber-500 text-neutral-900 px-4 py-2 text-xs font-semibold flex items-center justify-between shadow-sm z-20">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>This pad was updated from another device (Version {remoteUpdateAvailable}).</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => performRemoteSync(remoteUpdateAvailable, true)}
              className="px-3 py-1 bg-neutral-900 text-white rounded-lg text-xs font-bold hover:bg-neutral-800 transition"
            >
              Replace with latest
            </button>
            <button
              onClick={() => setRemoteUpdateAvailable(null)}
              className="px-2 py-1 text-neutral-800 hover:text-black transition"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Unsaved changes without password reminder banner */}
      {!password && isUnlocked && !loading && hasUnsavedChanges && (
        <div className="bg-[#18181b] border-b border-amber-500/30 px-4 py-2 flex items-center justify-between text-xs font-mono text-amber-300 z-20 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            <span>
              You haven&apos;t set a password yet — auto-save is paused until a password is set.
            </span>
          </div>
          <button
            onClick={() => setShowPasswordSetupModal(true)}
            className="px-3.5 py-1 bg-white hover:bg-amber-400 text-black font-bold rounded-full text-xs transition uppercase tracking-wider cursor-pointer"
          >
            Set Password
          </button>
        </div>
      )}

      {/* Main Workspace Area */}
      <main className="workbench-main flex-1 flex overflow-hidden relative" aria-label="Pad workspace">
        {loading ? (
          <div className="flex-1 flex items-center justify-center bg-[#0e0e10]">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-white/20 border-t-[#d71921] rounded-full animate-spin" />
              <span className="text-xs font-mono text-[#a1a1aa]">Loading pad...</span>
            </div>
          </div>
        ) : loadError ? (
          <div className="m-auto text-center p-6">
            <p role="alert">{loadError}</p>
            <button className="mt-4 underline" onClick={() => { initialRead.current = null; setLoadError(''); setAttempt(n => n + 1); }}>Retry loading</button>
          </div>
        ) : !isUnlocked ? (
          /* Locked Pad Overlay Screen */
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#0e0e10]">
            <div className="w-14 h-14 rounded-2xl bg-[#18181b] border border-[#242428] flex items-center justify-center text-[#d71921] mb-4 shadow-xl">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-3xl font-medium">This pad is locked</h1>
            <p className="mt-1.5 text-xs text-[#a1a1aa] max-w-sm font-sans">
              The notes for <span className="font-mono font-bold text-white px-2 py-0.5 bg-[#18181b] rounded border border-[#242428]">{slug}</span> are password protected.
            </p>
            <button
              onClick={() => setShowUnlockModal(true)}
              className="mt-6 px-6 py-2.5 bg-white hover:bg-[#d71921] text-black hover:text-white rounded-full text-xs font-mono font-bold tracking-wider transition flex items-center gap-2 shadow-lg"
            >
              <Lock className="w-4 h-4" />
              <span>Enter Password to Unlock</span>
            </button>
          </div>
        ) : (
          /* Unlocked Workspace: Editor and Split Preview */
          <div className="workbench-sheet flex-1 flex flex-col md:flex-row overflow-hidden relative min-h-0 min-w-0">
            {/* CodeMirror Editor Pane */}
            <div
              className={`flex flex-col min-w-0 min-h-0 ${
                isSplitView && activeTab?.language === 'markdown'
                  ? 'h-1/2 md:h-full md:w-1/2 border-b md:border-b-0 md:border-r border-[#242428]'
                  : 'h-full w-full'
              }`}
            >
              <div className="workbench-document"><h1>{activeTab?.title}</h1><span>{hasUnsavedChanges ? "Unsaved changes" : password ? "Encrypted pad" : "Local draft"}</span></div>
              <div className="flex-1 min-h-0"><CodeEditor
                key={activeTab?.id}
                value={activeTab?.content || ''}
                onChange={handleContentChange}
                language={activeTab?.language || 'text'}
                isDark={isDark}
                onCursorChange={handleCursorChange} /> </div>
            </div>

            {/* Live Markdown Split Preview */}
            {isSplitView && activeTab?.language === 'markdown' && (
              <div className="h-1/2 md:h-full md:w-1/2 overflow-hidden min-w-0 min-h-0">
                <MarkdownPreview content={previewContent} isDark={isDark} />
              </div>
            )}
          </div>
        )}
      </main>

      {saveError && <div role="alert" className="flex items-center justify-between gap-3 bg-amber-100 px-4 py-2 text-sm text-amber-950">
        <span>{saveError}</span>
        {isUnlocked && !consumed && !isDecoyActive && <button className="underline font-semibold" onClick={() => handleSave(false)}>Retry save</button>}
      </div>}
      {/* Status Bar Footer */}
      <footer className="workbench-status h-10 border-t border-[#242428] bg-black px-3 sm:px-4 flex items-center justify-between text-[11px] font-mono text-[#71717a] select-none shrink-0 overflow-hidden">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 truncate">
          <span className="flex items-center gap-1.5 text-white font-medium shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#d71921]" />
            {password || padExists ? 'Protected' : 'Local draft'}
          </span>

          <span className="text-[#38383e] hidden xs:inline">|</span>

          {/* Auto-save status with clear password requirement note */}
          {!password ? (
            <button
              onClick={() => setShowPasswordSetupModal(true)}
              className="flex items-center gap-1 text-amber-400 hover:text-amber-300 font-medium transition cursor-pointer truncate"
              disabled={!isUnlocked}
              title="Click to set password and enable auto-save"
            >
              <Clock className="w-3 h-3 text-amber-400 shrink-0" />
              <span className="truncate">Auto-save paused</span>
            </button>
          ) : (
            <span className="flex items-center gap-1 text-[#a1a1aa] shrink-0">
              <Clock className="w-3 h-3 text-[#d71921]" />
              <span className="hidden sm:inline">Auto-save: {autoSaveEnabled ? 'ON' : 'OFF'}</span>
              <span className="sm:hidden">Auto: {autoSaveEnabled ? 'ON' : 'OFF'}</span>
            </span>
          )}

          {statusMessage && (
            <span role="status" className="text-white font-mono font-medium ml-2 px-1.5 py-0.5 bg-[#d71921] rounded text-[10px] shrink-0">
              {statusMessage}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-4 text-[#a1a1aa] shrink-0 text-[10px] sm:text-[11px]">
          <span className="hidden md:inline">
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
          <span className="hidden sm:inline">{lineCount} lines</span>
          <span className="hidden lg:inline">{wordCount} words</span>
          <span className={charCount > 450000 ? 'text-[#d71921] font-bold' : ''}>
            {charCount > 9999 ? `${(charCount / 1000).toFixed(0)}k` : charCount.toLocaleString()} / 500k
          </span>
          <span className="hidden sm:inline">UTF-8</span>
        </div>
      </footer>

      {/* Unlock Existing Pad Modal */}
      <PasswordModal
        isOpen={showUnlockModal}
        onSubmit={handleUnlock}
        title="Unlock Pad"
        description={`Enter password to view notes for ${slug}.`}
        submitButtonText="Unlock Pad"
        isInitialSetup={false}
        slug={slug}
        onSuggestAlternative={(newSlug) => router.push(`/${newSlug}`)}
      />

      {/* Set Master Password for New Pad or Change Modal */}
      <PasswordModal
        isOpen={showPasswordSetupModal}
        onClose={() => setShowPasswordSetupModal(false)}
        onSubmit={handlePasswordSet}
        title={password ? 'Change Password' : 'Protect Your Pad'}
        description="Please choose a password to protect your pad so only you can access it."
        submitButtonText="Save & Protect"
        isInitialSetup={true}
        slug={slug}
      />

      {/* Settings Modal (TTL, Burn-after-read, Decoy Password, Auto-Save) */}
      <SettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        expiresAt={expiresAt}
        expiresInMinutes={expiresInMinutes}
        onExpiresChange={minutes => { setExpiresInMinutes(minutes); setExpiresAt(minutes ? Date.now() + minutes * 60000 : null); setSettingsRevision(n => n + 1); }}
        burnAfterRead={burnAfterRead}
        onBurnAfterReadChange={value => { setBurnAfterRead(value); setSettingsRevision(n => n + 1); }}
        autoSaveEnabled={autoSaveEnabled}
        onAutoSaveEnabledChange={handleAutoSaveToggle}
        autoSaveMode={autoSaveMode}
        onAutoSaveModeChange={setAutoSaveMode}
        decoyPassword={decoyPassword}
        onDecoyPasswordChange={value => { setDecoyPassword(value); setSettingsRevision(n => n + 1); }}
        decoyNoteContent={decoyContent}
        onDecoyNoteContentChange={value => { setDecoyContent(value); setSettingsRevision(n => n + 1); }}
      />

      {/* Share & Export Modal */}
      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        slug={slug}
        tabs={tabs}
        rawEncryptedJson={rawEncryptedJson}
      />
    </div>
  );
}
