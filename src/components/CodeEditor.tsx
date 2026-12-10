'use client';

import React, { useMemo, useCallback, useEffect, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { oneDark } from '@codemirror/theme-one-dark';
import type { Extension } from '@codemirror/state';
import { EditorView, ViewUpdate } from '@codemirror/view';

const languageLoaders: Record<string, () => Promise<Extension>> = {
  go: () => import('@codemirror/lang-go').then(m => m.go()),
  java: () => import('@codemirror/lang-java').then(m => m.java()),
  rust: () => import('@codemirror/lang-rust').then(m => m.rust()),
  sql: () => import('@codemirror/lang-sql').then(m => m.sql()),
  json: () => import('@codemirror/lang-json').then(m => m.json()),
  css: () => import('@codemirror/lang-css').then(m => m.css()),
  html: () => import('@codemirror/lang-html').then(m => m.html()),
  markdown: () => import('@codemirror/lang-markdown').then(m => m.markdown()),
  python: () => import('@codemirror/lang-python').then(m => m.python()),
  cpp: () => import('@codemirror/lang-cpp').then(m => m.cpp()),
  javascript: () => import('@codemirror/lang-javascript').then(m => m.javascript({ jsx: true })),
  typescript: () => import('@codemirror/lang-javascript').then(m => m.javascript({ jsx: true, typescript: true })),
};

const editorSetup = {
  lineNumbers: true,
  highlightActiveLineGutter: true,
  highlightSpecialChars: true,
  history: true,
  foldGutter: true,
  drawSelection: true,
  dropCursor: true,
  allowMultipleSelections: true,
  indentOnInput: true,
  syntaxHighlighting: true,
  bracketMatching: true,
  closeBrackets: true,
  autocompletion: true,
  rectangularSelection: true,
  crosshairCursor: true,
  highlightActiveLine: true,
  highlightSelectionMatches: true,
  closeBracketsKeymap: true,
  defaultKeymap: true,
  searchKeymap: true,
  historyKeymap: true,
  foldKeymap: true,
  completionKeymap: true,
  lintKeymap: true,
};

interface CodeEditorProps {
  value: string;
  onChange: (val: string) => void;
  language: string;
  isDark: boolean;
  onCursorChange?: (line: number, col: number) => void;
}

export default function CodeEditor({
  value,
  onChange,
  language,
  isDark,
  onCursorChange,
}: CodeEditorProps) {
  const [syntax, setSyntax] = useState<{ language: string; extension: Extension } | null>(null);
  useEffect(() => {
    let active = true;
    languageLoaders[language]?.().then(extension => {
      if (active) setSyntax({ language, extension });
    }).catch(() => { /* Plain text editing stays available offline. */ });
    return () => { active = false; };
  }, [language]);

  const updateCursor = useCallback((update: ViewUpdate) => {
    if (!onCursorChange || !(update.selectionSet || update.docChanged)) return;
    const head = update.state.selection.main.head;
    const line = update.state.doc.lineAt(head);
    onCursorChange(line.number, head - line.from + 1);
  }, [onCursorChange]);

  const extensions = useMemo(() => {
    const list: Extension[] = [EditorView.contentAttributes.of({ 'aria-label': 'Pad editor' })];
    if (syntax?.language === language) list.push(syntax.extension);
    // High contrast theme overrides for 100% visible text in dark and light modes
    const contrastTheme = EditorView.theme(
      isDark
        ? {
            '&': {
              backgroundColor: '#141416 !important',
              color: '#f8fafc !important',
            },
            '.cm-content': {
              caretColor: '#ffffff !important',
              color: '#f8fafc !important',
            },
            '.cm-cursor, .cm-dropCursor': {
              borderLeftColor: '#d71921 !important',
              borderLeftWidth: '2px !important',
            },
            '.cm-gutters': {
              backgroundColor: '#0f0f11 !important',
              color: '#64748b !important',
              borderRight: '1px solid #27272a !important',
            },
            '.cm-activeLine': {
              backgroundColor: '#1b1b1f !important',
            },
            '.cm-activeLineGutter': {
              backgroundColor: '#1b1b1f !important',
              color: '#ffffff !important',
            },
            '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection, .cm-line ::selection, .cm-line span::selection, ::selection': {
              backgroundColor: 'rgba(215, 25, 33, 0.55) !important',
            },
            '.cm-selectionMatch': {
              backgroundColor: 'rgba(255, 255, 255, 0.12) !important',
              outline: '1px solid rgba(255, 255, 255, 0.25) !important',
            },
          }
        : {
            '&': {
              backgroundColor: '#ffffff !important',
              color: '#0f172a !important',
            },
            '.cm-content': {
              caretColor: '#0f172a !important',
              color: '#0f172a !important',
            },
            '.cm-cursor, .cm-dropCursor': {
              borderLeftColor: '#d71921 !important',
              borderLeftWidth: '2px !important',
            },
            '.cm-gutters': {
              backgroundColor: '#f8fafc !important',
              color: '#94a3b8 !important',
              borderRight: '1px solid #e2e8f0 !important',
            },
            '.cm-activeLine': {
              backgroundColor: '#f1f5f9 !important',
            },
            '.cm-activeLineGutter': {
              backgroundColor: '#f1f5f9 !important',
              color: '#d71921 !important',
            },
            '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection, .cm-line ::selection, .cm-line span::selection, ::selection': {
              backgroundColor: 'rgba(215, 25, 33, 0.3) !important',
            },
            '.cm-selectionMatch': {
              backgroundColor: 'rgba(0, 0, 0, 0.08) !important',
              outline: '1px solid rgba(0, 0, 0, 0.2) !important',
            },
          },
      { dark: isDark }
    );

    if (isDark) {
      list.push(oneDark);
    }
    list.push(contrastTheme);
    list.push(EditorView.lineWrapping);

    return list;
  }, [language, syntax, isDark]);

  return (
    <div
      className={`w-full h-full flex flex-col overflow-hidden text-sm transition-colors ${
        isDark ? 'bg-[#141416] text-[#f8fafc]' : 'bg-white text-[#0f172a]'
      }`}
    >
      <CodeMirror
        placeholder="Start typing a note or paste a snippet…"
        value={value}
        height="100%"
        theme={isDark ? 'dark' : 'light'}
        extensions={extensions}
        onChange={onChange}
        onUpdate={updateCursor}
        indentWithTab={false}
        className="h-full font-mono text-[13.5px] leading-relaxed select-text"
        basicSetup={editorSetup}
      />
    </div>
  );
}
