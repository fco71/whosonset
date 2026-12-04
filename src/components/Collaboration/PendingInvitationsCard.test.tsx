import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PendingInvitationsCard from './PendingInvitationsCard';

const mocks = vi.hoisted(() => {
  let snapshotHandler: ((snapshot: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => void) | null = null;
  return {
    where: vi.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
    query: vi.fn((...parts: unknown[]) => parts),
    collection: vi.fn((_db: unknown, name: string) => name),
    doc: vi.fn((_db: unknown, name: string, id: string) => `${name}/${id}`),
    getDocs: vi.fn(async () => ({ docs: [{ id: 'notif-1' }] })),
    updateDoc: vi.fn(async () => undefined),
    onSnapshot: vi.fn((_query: unknown, onNext: typeof snapshotHandler) => {
      snapshotHandler = onNext;
      return vi.fn();
    }),
    callable: vi.fn(async () => ({ data: { ok: true } })),
    navigate: vi.fn(),
    emit(docs: Array<{ id: string; data: () => Record<string, unknown> }>) {
      snapshotHandler?.({ docs });
    },
  };
});

vi.mock('firebase/firestore', () => ({
  collection: mocks.collection,
  doc: mocks.doc,
  getDocs: mocks.getDocs,
  onSnapshot: mocks.onSnapshot,
  query: mocks.query,
  updateDoc: mocks.updateDoc,
  where: mocks.where,
}));
vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(() => ({})),
  httpsCallable: vi.fn(() => mocks.callable),
}));
vi.mock('../../firebase', () => ({ app: {}, db: {} }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'student-1' } }),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      key === 'collaboration.pendingInvites.body' ? `${options?.inviter} -> ${options?.workspace}` : key,
  }),
}));

describe('PendingInvitationsCard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists only the signed-in user\'s pending invitations', () => {
    render(<PendingInvitationsCard />);
    expect(mocks.where).toHaveBeenCalledWith('inviteeId', '==', 'student-1');
    expect(mocks.where).toHaveBeenCalledWith('status', '==', 'pending');
    expect(screen.queryByRole('button', { name: 'collaboration.pendingInvites.accept' })).toBeNull();

    act(() => mocks.emit([{ id: 'inv-1', data: () => ({ workspaceId: 'ws-1', workspaceName: 'Grupo A', inviterName: 'Prof', role: 'member' }) }]));
    expect(screen.getByText('Prof -> Grupo A')).toBeTruthy();
  });

  it('accepts through the callable, clears the bell notification and opens the group', async () => {
    render(<PendingInvitationsCard />);
    act(() => mocks.emit([{ id: 'inv-1', data: () => ({ workspaceId: 'ws-1', workspaceName: 'Grupo A', inviterName: 'Prof', role: 'member' }) }]));

    fireEvent.click(screen.getByRole('button', { name: 'collaboration.pendingInvites.accept' }));

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/collaboration/ws-1'));
    expect(mocks.callable).toHaveBeenCalledWith({ invitationId: 'inv-1', response: 'accept' });
    expect(mocks.where).toHaveBeenCalledWith('metadata.invitationId', '==', 'inv-1');
    expect(mocks.updateDoc).toHaveBeenCalledWith('notifications/notif-1', { status: 'accepted', isRead: true, read: true });
  });
});
