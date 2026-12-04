// Breakdown tag categories: picker order, legacy aliases, last-used memory.
//
// Older viewer builds defaulted the picker to the legacy 'character' type, which
// is not one of the listed options, so tags saved that way show up as a separate
// category from 'cast_member' in reports. Instead of migrating stored tags,
// every read path maps legacy types onto the current ones with canonicalTagType.

// Legacy type -> the current category it belongs to.
const LEGACY_TAG_TYPE_ALIASES: Record<string, string> = {
  character: 'cast_member',
  costume: 'wardrobe',
  makeup: 'makeup_hair',
};

export const canonicalTagType = (tagType: string): string =>
  LEGACY_TAG_TYPE_ALIASES[tagType] ?? tagType;

// Most-used categories first (production usage, Dec 2026), then the rest.
export const PRIMARY_TAG_TYPES = [
  'cast_member',
  'props',
  'set_dressing',
  'sound',
  'wardrobe',
  'art_department',
  'location',
  'makeup_hair',
  'background_actors',
  'vfx',
  'special_effects',
] as const;

export const MORE_TAG_TYPES = [
  'stunts',
  'vehicles',
  'camera',
  'animals',
  'animal_wrangler',
  'music',
  'greenery',
  'special_equipment',
  'security',
  'additional_labor',
  'mechanical_effects',
  'miscellaneous',
  'notes',
  'comments',
  'set',
  'sequence',
  'script_day',
  'unit',
  'other',
] as const;

export type PickerTagType = typeof PRIMARY_TAG_TYPES[number] | typeof MORE_TAG_TYPES[number];

const PICKER_TAG_TYPES: readonly string[] = [...PRIMARY_TAG_TYPES, ...MORE_TAG_TYPES];
export const DEFAULT_TAG_TYPE: PickerTagType = 'cast_member';
const LAST_TAG_TYPE_KEY = 'screenplay.lastTagType';

export const isPickerTagType = (value: unknown): value is PickerTagType =>
  typeof value === 'string' && PICKER_TAG_TYPES.includes(value);

export const readLastTagType = (): PickerTagType => {
  try {
    const stored = window.localStorage.getItem(LAST_TAG_TYPE_KEY);
    return isPickerTagType(stored) ? stored : DEFAULT_TAG_TYPE;
  } catch {
    return DEFAULT_TAG_TYPE;
  }
};

export const rememberTagType = (tagType: string) => {
  if (!isPickerTagType(tagType)) return;
  try {
    window.localStorage.setItem(LAST_TAG_TYPE_KEY, tagType);
  } catch {
    // Private mode or storage full: the picker just falls back to the default.
  }
};

// Text the user selected in the PDF, cleaned up to prefill the tag field. Tags are
// short names ("MARÍA", "revolver"); a longer selection (a whole action line) is
// not prefilled, so Enter can't save a paragraph as one tag by accident.
export const MAX_PREFILL_LENGTH = 60;
export const tagTextFromSelection = (selection: string): string => {
  const text = selection.replace(/\s+/g, ' ').trim();
  return text.length <= MAX_PREFILL_LENGTH ? text : '';
};
