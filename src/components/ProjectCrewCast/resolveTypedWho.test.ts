import { describe, expect, it, vi } from 'vitest';

vi.mock('../../firebase', () => ({ db: {}, app: {} }));
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => vi.fn() }));

import { resolveTypedWho } from './ProjectCrewCast';

const people = [
  { id: 'p1', name: 'Ana Pérez', linkState: 'unlinked' as const },
  { id: 'p2', name: 'Jose Pimentel', linkState: 'linked' as const, linkedUid: 'u2' }
];

describe('resolveTypedWho (Enter with a typed name)', () => {
  it('keeps the position open when nothing was typed', () => {
    expect(resolveTypedWho('   ', people)).toBeNull();
  });
  it('reuses an exact-name person already on the project', () => {
    expect(resolveTypedWho(' ana pérez ', people)).toEqual({ type: 'existing', personId: 'p1', name: 'Ana Pérez' });
  });
  it('adds anyone else as a placeholder, never as an invited member', () => {
    expect(resolveTypedWho('Carla Guzmán', people)).toEqual({ type: 'new', name: 'Carla Guzmán', email: '' });
  });
});
