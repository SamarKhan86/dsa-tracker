import { describe, expect, it } from 'vitest';
import { getSafeExternalUrl } from './urlSafety';

describe('urlSafety (getSafeExternalUrl)', () => {
  it('allows valid http and https URLs', () => {
    expect(
      getSafeExternalUrl('https://leetcode.com/problems/subarray-sum-equals-k/'),
    ).toBe('https://leetcode.com/problems/subarray-sum-equals-k/');
    expect(getSafeExternalUrl('  http://example.com/path?a=1#top  ')).toBe(
      'http://example.com/path?a=1#top',
    );
    expect(getSafeExternalUrl('HTTPS://TakeUForward.org/dsa')).toBe(
      'https://takeuforward.org/dsa',
    );
  });

  it('rejects javascript:, data:, vbscript:, file:, and obfuscated XSS schemes', () => {
    expect(getSafeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(getSafeExternalUrl('  JaVaScRiPt:alert(document.cookie)  ')).toBeNull();
    expect(getSafeExternalUrl('java\tscript:alert(1)')).toBeNull();
    expect(getSafeExternalUrl('java\nscript:alert(1)')).toBeNull();
    expect(
      getSafeExternalUrl('data:text/html,<script>alert(1)</script>'),
    ).toBeNull();
    expect(getSafeExternalUrl('vbscript:msgbox(1)')).toBeNull();
    expect(getSafeExternalUrl('file:///etc/passwd')).toBeNull();
    expect(getSafeExternalUrl('blob:https://example.com/123')).toBeNull();
  });

  it('rejects empty, nullish, protocol-relative, and malformed URLs', () => {
    expect(getSafeExternalUrl(undefined)).toBeNull();
    expect(getSafeExternalUrl(null)).toBeNull();
    expect(getSafeExternalUrl('')).toBeNull();
    expect(getSafeExternalUrl('   ')).toBeNull();
    expect(getSafeExternalUrl('//leetcode.com/problems/two-sum')).toBeNull();
    expect(getSafeExternalUrl('/problems/two-sum')).toBeNull();
    expect(getSafeExternalUrl('not a url')).toBeNull();
    expect(getSafeExternalUrl('https://')).toBeNull();
  });
});
