import { beforeEach, describe, expect, it } from 'vitest';
import { captureInviteIntent, clearInviteIntent, getInviteIntent } from './inviteIntent';

describe('invite intent', () => {
  beforeEach(() => clearInviteIntent());

  it('remembers the project from a sign-up invite link', () => {
    captureInviteIntent('/register', '?invite=El_Reloj');
    expect(getInviteIntent()).toBe('El_Reloj');
  });

  it('remembers the project from an existing-account invite link', () => {
    captureInviteIntent('/projects/El_Reloj', '?invite=accept');
    expect(getInviteIntent()).toBe('El_Reloj');
  });

  it('ignores other pages and malformed ids', () => {
    captureInviteIntent('/projects/El_Reloj', '');
    captureInviteIntent('/jobs', '?invite=El_Reloj');
    captureInviteIntent('/register', '?invite=../evil');
    expect(getInviteIntent()).toBe('');
  });
});
