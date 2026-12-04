import { describe, expect, it } from 'vitest';
import { isStaleChunkError } from './staleChunk';

describe('isStaleChunkError', () => {
  it('recognizes webpack and native dynamic-import chunk failures', () => {
    const chunk = Object.assign(new Error('Loading chunk 4008 failed.'), { name: 'ChunkLoadError' });
    expect(isStaleChunkError(chunk)).toBe(true);
    expect(isStaleChunkError(new Error('Loading CSS chunk 3381 failed.'))).toBe(true);
    expect(isStaleChunkError(new TypeError('Failed to fetch dynamically imported module: https://x/a.js'))).toBe(true);
  });
  it('ignores ordinary errors', () => {
    expect(isStaleChunkError(new Error('Missing or insufficient permissions.'))).toBe(false);
    expect(isStaleChunkError(undefined)).toBe(false);
  });
});
