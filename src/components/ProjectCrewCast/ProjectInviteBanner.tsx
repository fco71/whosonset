import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { errorMessage, ProjectInvite, respondToInvite, subscribeMyInvites } from '../../services/projectCrewCastService';

// Pending crew invites for the signed-in user: on one project (projectId given) or all of
// them (My Projects page). Accept/decline go through the respondToProjectInvite callable.

interface ProjectInviteBannerProps {
  projectId?: string;
  onAccepted?: () => void;
  standalone?: boolean;
  showProjectLinks?: boolean;
}

const ProjectInviteBanner: React.FC<ProjectInviteBannerProps> = ({ projectId, onAccepted, standalone, showProjectLinks }) => {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const uid = currentUser?.uid || '';
  const [invites, setInvites] = useState<ProjectInvite[]>([]);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!uid) { setInvites([]); return; }
    return subscribeMyInvites(uid, setInvites, err => console.error('[ProjectInviteBanner]', err), projectId);
  }, [uid, projectId]);

  if (!uid || invites.length === 0) return null;

  const respond = async (invite: ProjectInvite, accept: boolean) => {
    setBusyId(invite.id); setError('');
    try {
      await respondToInvite(invite.projectId, invite.personId, accept);
      if (accept) onAccepted?.();
    } catch (err) {
      setError(errorMessage(err, t('projectCrew.errors.respondFailed')));
    } finally {
      setBusyId('');
    }
  };

  const body = (
    <div className="space-y-2 mb-4">
      {invites.map(invite => (
        <div key={invite.id} className="flex flex-wrap items-center gap-3 p-3 rounded-lg border border-blue-200 bg-blue-50">
          <Mail className="w-5 h-5 text-blue-700 flex-none" aria-hidden="true" />
          <p className="flex-1 min-w-0 text-sm text-blue-900">
            {showProjectLinks ? (
              <>
                {t('projectCrew.invitedToPrefix')}{' '}
                <Link to={`/projects/${invite.projectId}`} className="font-medium underline">{invite.projectName}</Link>
              </>
            ) : t('projectCrew.invitedHere', { project: invite.projectName })}
            {invite.personName ? ` · ${t('projectCrew.invitedAs', { name: invite.personName })}` : ''}
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={busyId === invite.id} onClick={() => respond(invite, false)}
              className="px-3 py-1.5 text-sm rounded border border-blue-300 text-blue-800 bg-white hover:bg-blue-100">
              {t('projectCrew.actions.decline')}
            </button>
            <button type="button" disabled={busyId === invite.id} onClick={() => respond(invite, true)}
              className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700">
              {t('projectCrew.actions.accept')}
            </button>
          </div>
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );

  return standalone ? <div className="bg-white rounded-lg border border-gray-200 p-4">{body}</div> : body;
};

export default ProjectInviteBanner;
