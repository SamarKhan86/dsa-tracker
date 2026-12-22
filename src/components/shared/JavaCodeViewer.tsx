import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Code2, Copy, Eye, EyeOff } from 'lucide-react';
import { tokenizeJavaLines } from '../../lib/javaHighlight';
import { tokenizePythonLines } from '../../lib/pythonHighlight';

export interface JavaCodeViewerProps {
  code?: string;
  language?: 'java' | 'python';
  timeComplexity?: string;
  spaceComplexity?: string;
  defaultHidden?: boolean;
  compact?: boolean;
}

export function JavaCodeViewer({
  code,
  language = 'java',
  timeComplexity,
  spaceComplexity,
  defaultHidden = false,
  compact = false,
}: JavaCodeViewerProps) {
  const langLabel = language === 'python' ? 'Python' : 'Java';
  const [revealed, setRevealed] = useState<boolean>(!defaultHidden);
  const [copied, setCopied] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);

  const normalizedCode = code?.trimEnd() ?? '';
  const hasCode = normalizedCode.trim().length > 0;

  useEffect(() => {
    setRevealed(!defaultHidden);
  }, [defaultHidden, code]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const tokenizedLines = useMemo(() => {
    if (!hasCode || !revealed) {
      return [];
    }
    return language === 'python'
      ? tokenizePythonLines(normalizedCode)
      : tokenizeJavaLines(normalizedCode);
  }, [hasCode, normalizedCode, revealed, language]);

  const handleCopy = async () => {
    if (!hasCode) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(normalizedCode);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = normalizedCode;
        textarea.setAttribute('readonly', 'true');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      // Clipboard blocked in restricted context; fail silently without breaking UI.
    }
  };

  return (
    <div className="code-frame">
      <div className="code-frame-header">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[var(--text-primary)]">
            <Code2 size={14} strokeWidth={1.75} aria-hidden="true" />
            {langLabel}
          </span>
          {timeComplexity ? (
            <span
              className="tag font-mono-tabular"
              title={`Time complexity: ${timeComplexity}`}
            >
              Time: {timeComplexity}
            </span>
          ) : null}
          {spaceComplexity ? (
            <span
              className="tag font-mono-tabular"
              title={`Space complexity: ${spaceComplexity}`}
            >
              Space: {spaceComplexity}
            </span>
          ) : null}
        </div>

        {hasCode ? (
          <div className="flex items-center gap-1 shrink-0">
            {defaultHidden ? (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setRevealed((prev) => !prev)}
                aria-expanded={revealed}
              >
                {revealed ? (
                  <>
                    <EyeOff size={13} strokeWidth={1.75} aria-hidden="true" />
                    Hide
                  </>
                ) : (
                  <>
                    <Eye size={13} strokeWidth={1.75} aria-hidden="true" />
                    Reveal
                  </>
                )}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={handleCopy}
              aria-label={
                copied ? `${langLabel} solution copied` : `Copy ${langLabel} solution`
              }
            >
              {copied ? (
                <>
                  <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                  Copy
                </>
              )}
            </button>
          </div>
        ) : null}
      </div>

      {!hasCode ? (
        <div
          className="text-xs text-[var(--text-muted)]"
          style={{ padding: compact ? '8px 10px' : '12px' }}
        >
          No {langLabel} solution saved yet.
        </div>
      ) : !revealed ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2"
          style={{
            padding: compact ? '8px 10px' : '10px 12px',
            backgroundColor: 'var(--bg-input)',
          }}
        >
          <span className="text-xs text-[var(--text-muted)]">
            {langLabel} solution hidden for active recall
          </span>
          <button
            type="button"
            className={compact ? 'btn btn-xs' : 'btn btn-sm'}
            onClick={() => setRevealed(true)}
          >
            <Eye size={13} strokeWidth={1.75} aria-hidden="true" />
            Reveal {langLabel} solution
          </button>
        </div>
      ) : (
        <pre
          className="code-block scroll-thin"
          style={
            compact
              ? {
                  padding: '8px 10px',
                  fontSize: 'var(--text-xs)',
                  maxHeight: '280px',
                  overflowY: 'auto',
                }
              : undefined
          }
        >
          <code>
            {tokenizedLines.map((lineTokens, lineIdx) => (
              <span key={lineIdx} className="code-line">
                <span className="code-line-num" aria-hidden="true">
                  {lineIdx + 1}
                </span>
                <span>
                  {lineTokens.length > 0
                    ? lineTokens.map((token, tokenIdx) => (
                        <span
                          key={tokenIdx}
                          className={`java-tok-${token.type}`}
                        >
                          {token.value}
                        </span>
                      ))
                    : '\u00a0'}
                </span>
              </span>
            ))}
          </code>
        </pre>
      )}
    </div>
  );
}

export default JavaCodeViewer;
