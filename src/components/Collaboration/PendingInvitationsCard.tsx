import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { collection, doc, getDocs, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import toast from 'react-hot-toast';
import { app, db } from '../../firebase';
import { useAuth } from '../../contexts/AuthContext';

interface PendingInvitation {
  id: string;
  workspaceId: string;
  workspaceName: string;
  inviterName: string;
  role: string;
}

// Group invitations waiting for the signed-in user, shown at the top of the Groups
// tab. Before this, the only place to accept one was the bell notification, and
// half of all group invitations were never answered. Accept/Decline use the same
// respondToWorkspaceInvitation callable as the bell.
const PendingInvitationsCard: React.FC = () => {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [respondingId, setRespondingId] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) {
      setInvitations([]);
      return;
    }
    // Two equality filters: no composite index needed, and the read rule allows
    // inviteeId == auth.uid.
    const invitationsQuery = query(
      collection(db, 'workspaceInvitations'),
      where('inviteeId', '==', currentUser.uid),
      where('status', '==', 'pending')
    );
    return onSnapshot(invitationsQuery, snapshot => {
      setInvitations(snapshot.docs.map(invitationDoc => {
        const data = invitationDoc.data();
        return {
          id: invitationDoc.id,
          workspaceId: typeof data.workspaceId === 'string' ? data.workspaceId : '',
          workspaceName: typeof data.workspaceName === 'string' ? data.workspaceName : '',
          inviterName: typeof data.inviterName === 'string' ? data.inviterName : '',
          role: typeof data.role === 'string' && data.role ? data.role : 'member',
        };
      }));
    }, error => {
      console.error('[PendingInvitationsCard] Could not load invitations:', error);
    });
  }, [currentUser]);

  // The bell notification for this invitation would otherwise keep its Accept button
  // and fail with "already handled". Best effort: the invitation itself is what counts.
  const markInvitationNotifications = async (invitationId: string, status: 'accepted' | 'declined') => {
    if (!currentUser) return;
    try {
      const snapshot = await getDocs(query(
        collection(db, 'notifications'),
        where('userId', '==', currentUser.uid),
        where('metadata.invitationId', '==', invitationId)
      ));
      await Promise.all(snapshot.docs.map(notificationDoc => updateDoc(doc(db, 'notifications', notificationDoc.id), {
        status,
        isRead: true,
        read: true,
      })));
    } catch (error) {
      console.warn('[PendingInvitationsCard] Could not update the invitation notification:', error);
    }
  };

  const respond = async (invitation: PendingInvitation, response: 'accept' | 'decline') => {
    setRespondingId(invitation.id);
    try {
      const respondToWorkspaceInvitation = httpsCallable(getFunctions(app, 'us-central1'), 'respondToWorkspaceInvitation');
      await respondToWorkspaceInvitation({ invitationId: invitation.id, response });
      await markInvitationNotifications(invitation.id, response === 'accept' ? 'accepted' : 'declined');
      if (response === 'accept') {
        toast.success(t('notifications.invitationAccepted', 'Invitation accepted — opening the group.'));
        if (invitation.workspaceId) navigate(`/collaboration/${invitation.workspaceId}`);
      } else {
        toast.success(t('notifications.invitationDeclined', 'Group invitation declined.'));
      }
    } catch (error) {
      console.error('[PendingInvitationsCard] Could not respond to invitation:', error);
      const detail = (error as { message?: string } | null)?.message;
      toast.error(detail
        ? t('notifications.invitationRespondFailed', { detail, defaultValue: 'Could not respond to invitation: {{detail}}' })
        : t('notifications.invitationUpdateFailed', 'Could not update the group invitation.'));
    } finally {
      setRespondingId(null);
    }
  };

  if (invitations.length === 0) return null;

  return (
    <section
      className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4"
      aria-labelledby="pending-invitations-title"
    >
      <h3 id="pending-invitations-title" className="text-base font-semibold text-blue-900">
        {t('collaboration.pendingInvites.title', { count: invitations.length, defaultValue: 'Group invitations waiting for you ({{count}})' })}
      </h3>
      <ul className="mt-3 space-y-2">
        {invitations.map(invitation => (
          <li
            key={invitation.id}
            className="flex flex-col gap-3 rounded-lg bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm text-gray-800">
              {t('collaboration.pendingInvites.body', {
                inviter: invitation.inviterName || t('collaboration.notifications.someone'),
                workspace: invitation.workspaceName || t('collaboration.pendingInvites.unnamedGroup', 'a group'),
                role: t(`collaboration.roles.${invitation.role}`, { defaultValue: invitation.role }),
                defaultValue: '{{inviter}} invited you to {{workspace}} as {{role}}.',
              })}
            </p>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => respond(invitation, 'accept')}
                disabled={respondingId !== null}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {t('collaboration.pendingInvites.accept', 'Accept')}
              </button>
              <button
                type="button"
                onClick={() => respond(invitation, 'decline')}
                disabled={respondingId !== null}
                className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                {t('collaboration.pendingInvites.decline', 'Decline')}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default PendingInvitationsCard;
