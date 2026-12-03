import { describe, expect, it } from 'vitest';
import { catalogCounts, POSITION_CATALOG, resolveTemplate } from './positionCatalog';

describe('positionCatalog', () => {
  it('has unique position ids', () => {
    const ids = POSITION_CATALOG.flatMap(d => d.positions.map(p => p.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('resolves crew templates with department and title, cast with group and blank character', () => {
    expect(resolveTemplate('ac1', 'es')).toMatchObject({ kind: 'crew', department: 'Cámara', title: '1er asistente de cámara (foquista)' });
    expect(resolveTemplate('lead', 'en')).toMatchObject({ kind: 'cast', department: 'Lead', title: '' });
    expect(resolveTemplate('nope', 'en')).toBeNull();
  });

  it('orders templates in call-sheet order', () => {
    expect(resolveTemplate('director', 'en')!.order).toBeLessThan(resolveTemplate('dp', 'en')!.order);
    expect(resolveTemplate('dp', 'en')!.order).toBeLessThan(resolveTemplate('editor', 'en')!.order);
  });

  it('counts existing positions typed in either language, crew by title and cast by group', () => {
    const counts = catalogCounts([
      { kind: 'crew', title: 'Director of Photography' },
      { kind: 'crew', title: 'grip' },
      { kind: 'crew', title: 'Grip' },
      { kind: 'crew', title: 'Sonidista' },
      { kind: 'crew', title: 'Custom role' },
      { kind: 'cast', title: 'Rosa', department: 'Protagonista' }
    ]);
    expect(Object.fromEntries(counts)).toEqual({ dp: 1, grip: 2, soundMixer: 1, lead: 1 });
  });
});
