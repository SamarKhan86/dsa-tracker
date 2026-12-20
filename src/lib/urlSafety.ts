const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

/**
 * Validates and normalizes an external URL, strictly allowlisting ONLY
 * `http:` and `https:` protocols with a non-empty hostname.
 * Rejects `javascript:`, `data:`, `vbscript:`, `file:`, protocol-relative,
 * control-character obfuscated, and malformed URLs.
 */
export function getSafeExternalUrl(url?: string | null): string | null {
  if (typeof url !== 'string') {
    return null;
  }

  const trimmed = url.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}
