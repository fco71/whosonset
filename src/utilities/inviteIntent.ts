// "I clicked the invite for this project": remembered in this browser so that, once the
// person has an account with a verified email, the invite is accepted for them without a
// second click. Set from /register?invite=<projectId> and /projects/<id>?invite=accept.

const KEY = 'mfj.inviteIntent';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const validId = (value: string) => /^[A-Za-z0-9_-]{1,200}$/.test(value);

export function setInviteIntent(projectId: string): void {
  if (!validId(projectId)) return;
  try { localStorage.setItem(KEY, JSON.stringify({ projectId, at: Date.now() })); } catch { /* storage off */ }
}

export function getInviteIntent(): string {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!parsed || typeof parsed.projectId !== 'string' || typeof parsed.at !== 'number') return '';
    if (Date.now() - parsed.at > MAX_AGE_MS) { clearInviteIntent(); return ''; }
    return validId(parsed.projectId) ? parsed.projectId : '';
  } catch {
    return '';
  }
}

export function clearInviteIntent(): void {
  try { localStorage.removeItem(KEY); } catch { /* storage off */ }
}

// Reads an invite link from the current URL (any page, signed in or not).
export function captureInviteIntent(pathname: string, search: string): void {
  const invite = new URLSearchParams(search).get('invite') || '';
  if (!invite) return;
  const projectMatch = pathname.match(/^\/projects\/([^/]+)\/?$/);
  if (projectMatch && invite === 'accept') {
    setInviteIntent(decodeURIComponent(projectMatch[1]));
  } else if (/^\/register\/?$/.test(pathname)) {
    setInviteIntent(invite);
  }
}
