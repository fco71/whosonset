import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { Mail, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { errorMessage, ProjectInvite, respondToInvite, subscribeMyInvites } from '../../services/projectCrewCastService';
import { clearInviteIntent, getInviteIntent } from '../../utilities/inviteIntent';

// Shown on every page while the signed-in (verified) user has a pending crew invite, so an
// invite sent before they had an account leads straight to "Accept" right after sign-up.
// "Later" hides an invite for this browser session; it comes back on the next visit.
// If the person got here by clicking that project's invite link (inviteIntent), the click
// was their acceptance: the invite is accepted for them as soon as their email is verified.

const LATER_KEY = 'mfj.invitePrompt.later';

function readLater(): string[] {
  try {
    const raw = sessionStorage.getItem(LATER_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(v => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

const PendingInvitePrompt: React.FC = () => {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const uid = currentUser?.uid || '';
  const verified = currentUser?.emailVerified === true;
  const [invites, setInvites] = useState<ProjectInvite[]>([]);
  const [later, setLater] = useState<string[]>(readLater);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const autoTried = useRef(new Set<string>());

  // Clicked invite link → accept it without a second click.
  useEffect(() => {
    const intent = getInviteIntent();
    if (!intent) return;
    const invite = invites.find(i => i.projectId === intent);
    if (!invite || autoTried.current.has(invite.id)) return;
    autoTried.current.add(invite.id);
    clearInviteIntent();
    setBusy(true);
    respondToInvite(invite.projectId, invite.personId, true)
      .then(() => {
        toast.success(t('projectCrew.invitePrompt.joined', { project: invite.projectName }));
        navigate(`/projects/${invite.projectId}`);
      })
      .catch(err => setError(errorMessage(err, t('projectCrew.errors.respondFailed'))))
      .finally(() => setBusy(false));
  }, [invites, navigate, t]);

  useEffect(() => {
    if (!uid || !verified) { setInvites([]); return; }
    return subscribeMyInvites(uid, setInvites, err => console.error('[PendingInvitePrompt]', err));
  }, [uid, verified]);

  const visible = invites.filter(invite =>
    !later.includes(invite.id) &&
    // The project page already shows its own Accept/Decline banner.
    !location.pathname.startsWith(`/projects/${invite.projectId}`)
  );
  const invite = visible[0];
  if (!invite) return null;

  const postpone = () => {
    const next = Array.from(new Set([...later, invite.id]));
    setLater(next);
    try { sessionStorage.setItem(LATER_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    setError('');
  };

  const respond = async (accept: boolean) => {
    setBusy(true); setError('');
    try {
      await respondToInvite(invite.projectId, invite.personId, accept);
      if (accept) navigate(`/projects/${invite.projectId}`);
    } catch (err) {
      setError(errorMessage(err, t('projectCrew.errors.respondFailed')));
    } finally {
      setBusy(false);
    }
  };

  const roles = (invite.roles || []).filter(Boolean);

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4" role="dialog"
      aria-modal="true" aria-labelledby="pending-invite-title">
      <div className="relative w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <button type="button" onClick={postpone} aria-label={t('projectCrew.invitePrompt.later')}
          className="absolute right-3 top-3 rounded p-1 text-gray-500 hover:bg-gray-100">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-blue-50">
          <Mail className="h-5 w-5 text-blue-700" aria-hidden="true" />
        </div>
        <h2 id="pending-invite-title" className="mb-2 text-lg font-semibold text-gray-900">
          {t('projectCrew.invitePrompt.title', { project: invite.projectName })}
        </h2>
        {roles.length > 0 && (
          <p className="mb-2 text-sm font-medium text-gray-800">
            {t('projectCrew.invitePrompt.roles', { roles: roles.join(', ') })}
          </p>
        )}
        <p className="mb-4 text-sm text-gray-600">{t('projectCrew.invitePrompt.body')}</p>
        {visible.length > 1 && (
          <p className="mb-4 text-xs text-gray-500">{t('projectCrew.invitePrompt.more', { count: visible.length - 1 })}</p>
        )}
        {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={postpone} disabled={busy}
            className="rounded px-3 py-2 text-sm text-gray-600 hover:bg-gray-100">
            {t('projectCrew.invitePrompt.later')}
          </button>
          <button type="button" onClick={() => respond(false)} disabled={busy}
            className="rounded border border-gray-300 px-3 py-2 text-sm text-gray-800 hover:bg-gray-50">
            {t('projectCrew.invitePrompt.decline')}
          </button>
          <button type="button" onClick={() => respond(true)} disabled={busy}
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            {t('projectCrew.invitePrompt.accept')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PendingInvitePrompt;
