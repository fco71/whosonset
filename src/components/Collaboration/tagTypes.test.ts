import { afterEach, describe, expect, it } from 'vitest';
import {
  canonicalTagType,
  DEFAULT_TAG_TYPE,
  MORE_TAG_TYPES,
  PRIMARY_TAG_TYPES,
  readLastTagType,
  rememberTagType,
  tagTextFromSelection,
} from './tagTypes';

describe('tagTypes', () => {
  afterEach(() => window.localStorage.clear());

  it('maps legacy tag types onto current categories', () => {
    expect(canonicalTagType('character')).toBe('cast_member');
    expect(canonicalTagType('costume')).toBe('wardrobe');
    expect(canonicalTagType('makeup')).toBe('makeup_hair');
    expect(canonicalTagType('props')).toBe('props');
  });

  it('defaults to cast and never to a legacy type', () => {
    expect(readLastTagType()).toBe(DEFAULT_TAG_TYPE);
    expect(DEFAULT_TAG_TYPE).toBe('cast_member');
    window.localStorage.setItem('screenplay.lastTagType', 'character');
    expect(readLastTagType()).toBe('cast_member');
  });

  it('remembers the last picker category', () => {
    rememberTagType('set_dressing');
    expect(readLastTagType()).toBe('set_dressing');
    rememberTagType('character');
    expect(readLastTagType()).toBe('set_dressing');
  });

  it('lists every picker category once', () => {
    const all = [...PRIMARY_TAG_TYPES, ...MORE_TAG_TYPES];
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(30);
  });

  it('cleans up a PDF text selection for the tag field', () => {
    expect(tagTextFromSelection('  MARÍA\n  (30s) ')).toBe('MARÍA (30s)');
    expect(tagTextFromSelection('x'.repeat(60))).toHaveLength(60);
    expect(tagTextFromSelection('x'.repeat(61))).toBe('');
  });
});
