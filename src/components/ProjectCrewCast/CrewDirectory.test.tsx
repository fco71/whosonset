import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../firebase', () => ({ db: {}, app: {}, auth: {} }));
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => vi.fn() }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${Object.values(params).join(',')}` : key),
    i18n: { language: 'en' }
  })
}));

import { CrewDirectory, RowMenu } from './ProjectCrewCast';

const entries = [
  { key: '1', uid: 'u1', name: 'Ana', title: 'Director of Photography', department: 'Camera', kind: 'crew' as const, order: 1 },
  { key: '2', uid: 'u2', name: 'Luis', title: '1st AC', department: 'Camera', kind: 'crew' as const, order: 2 },
  { key: '3', title: 'Production Sound Mixer', department: 'Sound', kind: 'crew' as const, pending: true, order: 3 },
  { key: '4', uid: 'u4', name: 'Yasser', title: 'Andrés', department: 'Lead', kind: 'cast' as const, order: 4 }
];

describe('CrewDirectory', () => {
  it('groups by department and isolates one department', () => {
    render(<MemoryRouter><CrewDirectory entries={entries} /></MemoryRouter>);
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(screen.getByText('projectCrew.pendingConfirmation')).toBeTruthy();
    expect(screen.getByText('Yasser')).toBeTruthy();
    // Focus on Camera only.
    fireEvent.click(screen.getByRole('button', { name: /Camera/ }));
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(screen.getByText('Luis')).toBeTruthy();
    expect(screen.queryByText('Yasser')).toBeNull();
    expect(screen.queryByText('projectCrew.pendingConfirmation')).toBeNull();
    // Back to all.
    fireEvent.click(screen.getByRole('button', { name: 'projectCrew.view.allDepartments' }));
    expect(screen.getByText('Yasser')).toBeTruthy();
  });

  it('switches between crew and cast', () => {
    render(<MemoryRouter><CrewDirectory entries={entries} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'projectCrew.view.scope.cast' }));
    expect(screen.getByText('Yasser')).toBeTruthy();
    expect(screen.queryByText('Ana')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'projectCrew.view.scope.crew' }));
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(screen.queryByText('Yasser')).toBeNull();
  });

  it('shows producer-confirmed people by name, without a profile link', () => {
    render(<MemoryRouter><CrewDirectory entries={[
      { key: 'c', name: 'Juan Pérez', title: 'Papolo', department: 'Lead', kind: 'cast' as const, confirmed: true, order: 1 }
    ]} /></MemoryRouter>);
    expect(screen.getByText('Juan Pérez')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText('projectCrew.pendingConfirmation')).toBeNull();
  });

  it('never shows a name for a pending role', () => {
    render(<MemoryRouter><CrewDirectory entries={[{ ...entries[2], name: 'Secret' }]} /></MemoryRouter>);
    expect(screen.queryByText('Secret')).toBeNull();
  });
});

describe('RowMenu', () => {
  it('opens, runs an item and closes', () => {
    const onSelect = vi.fn();
    render(<RowMenu label="More" items={[{ label: 'Resend', onSelect }, { label: 'Delete role', onSelect: vi.fn(), danger: true }]} />);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Resend' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
