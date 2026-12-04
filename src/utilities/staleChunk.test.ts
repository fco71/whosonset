import { describe, expect, it } from 'vitest';
import { isStaleChunkError, staleChunkUrl } from './staleChunk';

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

describe('staleChunkUrl', () => {
  it('finds the failed file from webpack errors', () => {
    const js = Object.assign(new Error('Loading chunk 4008 failed.\n(error: http://localhost:3000/static/js/4008.abcd1234.chunk.js)'), {
      name: 'ChunkLoadError',
      request: 'http://localhost:3000/static/js/4008.abcd1234.chunk.js',
    });
    expect(staleChunkUrl(js)).toBe('http://localhost:3000/static/js/4008.abcd1234.chunk.js');
    expect(staleChunkUrl(new Error('Loading CSS chunk 3381 failed.\n(/static/css/3381.abcd1234.css)')))
      .toBe('http://localhost:3000/static/css/3381.abcd1234.css');
  });
  it('ignores other origins and errors without a URL', () => {
    expect(staleChunkUrl(Object.assign(new Error('x'), { request: 'https://cdn.example.com/a.js' }))).toBeNull();
    expect(staleChunkUrl(new Error('Loading chunk 1 failed.'))).toBeNull();
  });
});
