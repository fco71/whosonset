import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { Clock, Contact, Mail, MoreHorizontal, Pencil, Plus, Trash2, UserPlus, Users, X } from 'lucide-react';
import { db } from '../../firebase';
import { useAuth } from '../../contexts/AuthContext';
import {
  addPerson,
  addPosition,
  cancelInvite,
  deletePerson,
  deletePosition,
  displayStateOf,
  DisplayState,
  errorMessage,
  invitePerson,
  InviteOptions,
  InviteResult,
  PersonInput,
  PositionInput,
  PositionKind,
  ProjectCredit,
  ProjectPerson,
  ProjectPosition,
  ProjectCandidate,
  subscribeCandidates,
  addCandidate,
  removeCandidate,
  updateCandidateNote,
  subscribePeople,
  subscribePositions,
  unlinkPerson,
  setProjectEditor,
  setEditorOnAccept,
  updatePerson,
  updatePosition,
  CAST_DEPARTMENT_KEY,
  departmentKeyOf,
  setDepartmentHead,
  setPersonConfirmed
} from '../../services/projectCrewCastService';
import ContactSheetDialog from './ContactSheetDialog';
import { CrewSearchResult, fetchCrewProfilesByIds, searchCrewProfiles } from '../Collaboration/crewSearch';
import ProjectInviteBanner from './ProjectInviteBanner';
import {
  catalogCounts,
  Lang,
  langOf,
  POSITION_CATALOG,
} from './positionCatalog';
import { avatarStyle } from '../../utilities/avatarColor';

// Crew and cast for a project. Three views:
//  - owner: people + positions, assign placeholders, invite/withdraw/remove
//  - crew (in crewMemberIds): read-only sheet from positions, can leave
//  - everyone else: public credits (linked people who accepted) only

interface ProjectCrewCastProps {
  project: {
    id: string;
    owner_uid: string;
    crewMemberIds?: string[];
    editorIds?: string[];
    departmentHeads?: Record<string, string[]>;
    credits?: ProjectCredit[];
  };
  onAccessChanged?: () => void;
}

type Profiles = Record<string, CrewSearchResult>;

// First letter of the first two words, ignoring punctuation like "(" or quotes.
const initialsOf = (name: string) =>
  name.split(/\s+/).map(part => part.match(/[\p{L}\p{N}]/u)?.[0] || '').filter(Boolean)
    .slice(0, 2).join('').toUpperCase() || '?';

export const CrewAvatar: React.FC<{ name?: string | null; state: DisplayState; photo?: string; size?: 'sm' | 'md'; confirmed?: boolean }> = ({ name, state, photo, size = 'md', confirmed }) => {
  const dims = size === 'sm' ? 'w-7 h-7 text-xs' : 'w-10 h-10 text-sm';
  const base = `relative flex-none ${dims} rounded-full flex items-center justify-center font-medium`;
  if (state === 'open') {
    return (
      <div className={`${base} border-2 border-dashed border-gray-300 text-gray-400`} aria-hidden="true">
        <UserPlus className="w-4 h-4" />
      </div>
    );
  }
  // Confirmed by the producer but not on the site: full color, no "on crew" dot.
  if (confirmed && state !== 'linked' && state !== 'declined') {
    return <div className={base} style={avatarStyle(name)} aria-hidden="true">{initialsOf(name || '')}</div>;
  }
  if (state === 'linked') {
    return (
      <div className={base} style={photo ? undefined : avatarStyle(name)} aria-hidden="true">
        {photo ? <img src={photo} alt="" className="w-10 h-10 rounded-full object-cover" /> : initialsOf(name || '')}
        <span className="absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full bg-green-500 border-2 border-white" />
      </div>
    );
  }
  if (state === 'invited') {
    return (
      <div className={`${base} bg-gray-100 text-gray-500 opacity-80`} aria-hidden="true">
        {initialsOf(name || '')}
        <span className="absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full bg-amber-400 border-2 border-white" />
      </div>
    );
  }
  return (
    <div className={`${base} border-2 border-dashed border-gray-400 text-gray-400 grayscale`} aria-hidden="true">
      {initialsOf(name || '')}
    </div>
  );
};

const StatePill: React.FC<{ state: DisplayState; matched?: boolean; byEmail?: boolean; member?: boolean; confirmed?: boolean }> = ({ state, matched, byEmail, member, confirmed }) => {
  const { t } = useTranslation();
  if (state === 'open') return null;
  if (confirmed && state !== 'linked' && state !== 'declined') {
    return (
      <span className="text-xs px-2 py-0.5 rounded bg-emerald-50 text-emerald-800" title={t('projectCrew.state.confirmedHint')}>
        {t(state === 'invited' ? 'projectCrew.state.confirmedInvited' : 'projectCrew.state.confirmed')}
      </span>
    );
  }
  if (matched && (state === 'unlinked' || state === 'declined')) {
    return <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700">{t('projectCrew.state.justJoined')}</span>;
  }
  if (member && state === 'unlinked') {
    return <span className="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-600">{t('projectCrew.state.notInvited')}</span>;
  }
  const styles: Record<string, string> = {
    linked: 'bg-green-50 text-green-700',
    invited: 'bg-amber-50 text-amber-700',
    unlinked: 'bg-gray-100 text-gray-600',
    declined: 'bg-red-50 text-red-700'
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded inline-flex items-center gap-1 ${styles[state]}`}>
      {state === 'invited' && <Clock className="w-3 h-3" aria-hidden="true" />}
      {t(state === 'invited' && byEmail ? 'projectCrew.state.invitedByEmail' : `projectCrew.state.${state}`)}
    </span>
  );
};

// --- Forms -------------------------------------------------------------------------------

const PersonForm: React.FC<{
  initial?: ProjectPerson;
  onSave: (input: PersonInput) => Promise<void>;
  onCancel: () => void;
}> = ({ initial, onSave, onCancel }) => {
  const { t } = useTranslation();
  const [form, setForm] = useState<PersonInput>({
    name: initial?.name || '', email: initial?.email || '', phone: initial?.phone || '', notes: initial?.notes || ''
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const emailLocked = !!initial && initial.linkState !== 'unlinked' && initial.linkState !== 'declined';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { setError(t('projectCrew.errors.nameRequired')); return; }
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email.trim())) { setError(t('projectCrew.errors.badEmail')); return; }
    setSaving(true);
    try { await onSave(form); } catch (err) { setError(errorMessage(err, t('projectCrew.errors.saveFailed'))); setSaving(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3 p-4 bg-gray-50 rounded-lg border border-gray-200">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-sm text-gray-700">{t('projectCrew.fields.name')}
          <input className="mt-1 w-full border rounded px-3 py-2 text-gray-900" value={form.name}
            onChange={e => { setForm({ ...form, name: e.target.value }); setError(''); }} maxLength={120} autoFocus />
        </label>
        <label className="text-sm text-gray-700">{t('projectCrew.fields.email')}
          <input type="email" className="mt-1 w-full border rounded px-3 py-2 text-gray-900" value={form.email}
            disabled={emailLocked}
            onChange={e => { setForm({ ...form, email: e.target.value }); setError(''); }} maxLength={254}
            placeholder="ana@example.com" />
        </label>
        <label className="text-sm text-gray-700">{t('projectCrew.fields.phone')}
          <input className="mt-1 w-full border rounded px-3 py-2 text-gray-900" value={form.phone}
            onChange={e => setForm({ ...form, phone: e.target.value })} maxLength={40} />
        </label>
        <label className="text-sm text-gray-700">{t('projectCrew.fields.notes')}
          <input className="mt-1 w-full border rounded px-3 py-2 text-gray-900" value={form.notes}
            onChange={e => setForm({ ...form, notes: e.target.value })} maxLength={2000} />
        </label>
      </div>
      <p className="text-xs text-gray-500">{t('projectCrew.privacyHint')}</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancel} className="px-3 py-2 text-sm rounded border border-gray-300 text-gray-700">{t('common.cancel', 'Cancel')}</button>
        <button type="submit" disabled={saving} className="px-3 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700">{t('projectCrew.actions.save')}</button>
      </div>
    </form>
  );
};

// Who holds a position: one name box. Matches people already on this project and site
// members; anything else becomes a placeholder (someone not on the site yet).
export type WhoChoice =
  | { type: 'existing'; personId: string; name: string }
  | { type: 'member'; uid: string; name: string; avatar?: string }
  | { type: 'new'; name: string; email: string }
  | { type: 'me'; name: string };

const WhoPicker: React.FC<{
  value: WhoChoice | null;
  onChange: (who: WhoChoice | null) => void;
  people: ProjectPerson[];
  positionsByPerson: Record<string, string[]>;
  ownerUid: string;
  ownerName: string;
  ownerPhoto?: string;
  autoFocus?: boolean;
  onTextChange?: (text: string, exactMember?: WhoChoice | null) => void;
}> = ({ value, onChange, people, positionsByPerson, ownerUid, ownerName, ownerPhoto, autoFocus, onTextChange }) => {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [members, setMembers] = useState<CrewSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) { setMembers([]); return; }
    const timer = setTimeout(() => {
      searchCrewProfiles(q, { excludeUid: ownerUid }).then(setMembers).catch(() => setMembers([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [text, ownerUid]);

  // Tell the form what was typed, and whether it exactly names one site member (used when
  // Enter is pressed without picking). Kept above the early return: hooks must not be conditional.
  const typed = text.trim().toLowerCase();
  const exactMembers = members.filter(m => m.name.trim().toLowerCase() === typed
    && !people.some(p => p.linkedUid === m.id || p.invitedUid === m.id));
  const exactMember: WhoChoice | null = typed && exactMembers.length === 1
    ? { type: 'member', uid: exactMembers[0].id, name: exactMembers[0].name, avatar: exactMembers[0].avatar } : null;
  const exactMemberId = exactMember?.type === 'member' ? exactMember.uid : '';
  useEffect(() => { onTextChange?.(text, exactMember); }, [text, exactMemberId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (value) {
    const hint = value.type === 'member' ? t('projectCrew.who.memberHint')
      : value.type === 'new' ? t('projectCrew.who.newHint')
        : value.type === 'me' ? '' : t('projectCrew.who.existingHint');
    return (
      <div className="space-y-2">
        {/* Same 40px height as the dropdowns so the row lines up. */}
        <div className="h-10 flex items-center gap-2 px-2 rounded border border-gray-300 bg-white">
          <CrewAvatar size="sm" name={value.name} state={value.type === 'new' ? 'unlinked' : 'linked'}
            photo={value.type === 'member' ? value.avatar : value.type === 'me' ? ownerPhoto : undefined} />
          <span className="flex-1 min-w-0 text-sm text-gray-900 truncate">{value.name}</span>
          {value.type === 'me' && <span className="text-xs px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">{t('projectCrew.who.you')}</span>}
          <button type="button" onClick={() => { onChange(null); setText(''); }} aria-label={t('projectCrew.who.clear')}
            className="p-1 text-gray-400 hover:text-gray-700"><X className="w-4 h-4" /></button>
        </div>
        {hint && <p className="text-xs text-gray-500">{hint}</p>}
        {value.type === 'new' && (
          <label className="block text-sm text-gray-700">{t('projectCrew.fields.emailOptional')}
            <input type="email" className="mt-1 w-full h-10 border rounded px-3 text-gray-900" value={value.email}
              onChange={e => onChange({ ...value, email: e.target.value })} maxLength={254} placeholder="ana@example.com" />
            <span className="block text-xs text-gray-500 mt-1">{t('projectCrew.privacyHint')}</span>
          </label>
        )}
      </div>
    );
  }

  const q = text.trim().toLowerCase();
  const projectMatches = q ? people.filter(p => p.name.toLowerCase().includes(q)) : [];
  const linkedUids = new Set(people.map(p => p.linkedUid || p.invitedUid).filter(Boolean));
  const memberMatches = members.filter(m => !linkedUids.has(m.id));
  const exact = projectMatches.some(p => p.name.trim().toLowerCase() === q) || memberMatches.some(m => m.name.trim().toLowerCase() === q);

  // One flat list so ↑/↓ + Enter can pick any suggestion.
  const options: Array<{ key: string; choice: WhoChoice; avatar: React.ReactNode; title: string; sub?: string; you?: boolean }> = [];
  if (!q || ownerName.toLowerCase().includes(q)) {
    options.push({ key: 'me', choice: { type: 'me', name: ownerName }, title: ownerName, you: true,
      avatar: <CrewAvatar size="sm" name={ownerName} state="linked" photo={ownerPhoto} /> });
  }
  projectMatches.forEach(p => options.push({
    key: `p-${p.id}`, choice: { type: 'existing', personId: p.id, name: p.name }, title: p.name,
    sub: (positionsByPerson[p.id] || []).join(', ') || t('projectCrew.who.onProject'),
    avatar: <CrewAvatar size="sm" name={p.name} state={p.linkState} />
  }));
  memberMatches.forEach(m => options.push({
    key: `m-${m.id}`, choice: { type: 'member', uid: m.id, name: m.name, avatar: m.avatar }, title: m.name, sub: m.role,
    avatar: <CrewAvatar size="sm" name={m.name} state="linked" photo={m.avatar} />
  }));
  if (q && !exact) {
    options.push({ key: 'new', choice: { type: 'new', name: text.trim(), email: '' },
      title: t('projectCrew.who.addNew', { name: text.trim() }),
      avatar: <CrewAvatar size="sm" name={text} state="unlinked" /> });
  }

  const pick = (choice: WhoChoice) => { onChange(choice); setOpen(false); setActive(-1); };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (!options.length) return;
      setActive(i => e.key === 'ArrowDown' ? (i + 1) % options.length : (i <= 0 ? options.length - 1 : i - 1));
    } else if (e.key === 'Enter' && open && active >= 0 && options[active]) {
      // Enter on a highlighted suggestion picks it; otherwise Enter submits the form and the
      // typed name is kept (see resolveTypedWho).
      e.preventDefault();
      pick(options[active].choice);
    } else if (e.key === 'Escape') {
      setOpen(false); setActive(-1);
    }
  };

  return (
    <div className="relative">
      <input className="w-full h-10 border rounded px-3 text-gray-900 bg-white" value={text} autoFocus={autoFocus}
        onChange={e => { setText(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
        onBlur={() => setTimeout(() => { setOpen(false); setActive(-1); }, 150)}
        role="combobox" aria-expanded={open && options.length > 0} aria-autocomplete="list"
        aria-activedescendant={active >= 0 && options[active] ? `who-opt-${options[active].key}` : undefined}
        placeholder={t('projectCrew.who.placeholder')} aria-label={t('projectCrew.fields.assignee')} />
      {open && options.length > 0 && (
        <ul role="listbox" className="absolute z-20 mt-1 w-full max-h-72 overflow-y-auto rounded border border-gray-200 bg-white shadow-lg">
          {options.map((option, index) => (
            <li key={option.key} id={`who-opt-${option.key}`} role="option" aria-selected={index === active}>
              <button type="button" tabIndex={-1} onMouseDown={e => e.preventDefault()} onMouseEnter={() => setActive(index)}
                onClick={() => pick(option.choice)}
                className={`w-full flex items-center gap-3 px-3 py-2 text-left ${index === active ? 'bg-blue-50' : 'hover:bg-gray-50'}`}>
                {option.avatar}
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-gray-900 truncate">{option.title}</span>
                  {option.sub && <span className="block text-xs text-gray-500 truncate">{option.sub}</span>}
                </span>
                {option.you && <span className="text-xs px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">{t('projectCrew.who.you')}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-gray-500 mt-1">{t('projectCrew.who.emptyHint')}</p>
    </div>
  );
};

// Enter pressed with a typed name but nothing picked: reuse an exact-name person on this
// project, else add the name as a placeholder. Never auto-invites a site member.
export function resolveTypedWho(text: string, people: ProjectPerson[], exactMember?: WhoChoice | null): WhoChoice | null {
  const name = text.trim();
  if (!name) return null;
  const match = people.find(p => p.name.trim().toLowerCase() === name.toLowerCase());
  if (match) return { type: 'existing', personId: match.id, name: match.name };
  // Exactly one site member with this name: keep them as the candidate (still not invited).
  if (exactMember) return exactMember;
  return { type: 'new', name, email: '' };
}

const OTHER = '__other';
const norm = (s: string | null | undefined) => (s || '').trim().toLowerCase();
const matchesLabel = (label: { en: string; es: string }, value: string) =>
  norm(label.en) === norm(value) || norm(label.es) === norm(value);
const CREW_CATALOG = POSITION_CATALOG.filter(d => d.kind === 'crew');
const CAST_TYPES = POSITION_CATALOG.find(d => d.kind === 'cast')!.positions;

interface FormProps {
  people: ProjectPerson[];
  positionsByPerson: Record<string, string[]>;
  ownerUid: string;
  ownerName: string;
  ownerPhoto?: string;
  focusWho?: boolean;
  lang: Lang;
  onSave: (input: PositionInput, who: WhoChoice | null) => Promise<void>;
  onCancel: () => void;
}

const fieldClass = 'w-full h-10 border rounded px-3 text-gray-900 bg-white';
const labelClass = 'block text-sm text-gray-700 mb-1';

// Shared Who state: a picked choice, or whatever was typed when Enter was pressed.
function useWho(initial: ProjectPosition | undefined, people: ProjectPerson[]) {
  const initialPerson = initial?.assigneeId ? people.find(p => p.id === initial.assigneeId) : undefined;
  const [who, setWho] = useState<WhoChoice | null>(
    initial?.assigneeId ? { type: 'existing', personId: initial.assigneeId, name: initialPerson?.name || initial.assigneeName || '' } : null
  );
  const [whoText, setWhoText] = useState('');
  const [exactMember, setExactMember] = useState<WhoChoice | null>(null);
  const [whoKey, setWhoKey] = useState(0);
  return {
    who, setWho, whoKey,
    setWhoText: (text: string, member?: WhoChoice | null) => { setWhoText(text); setExactMember(member ?? null); },
    final: () => who ?? resolveTypedWho(whoText, people, exactMember),
    reset: () => { setWho(null); setWhoText(''); setExactMember(null); setWhoKey(k => k + 1); }
  };
}

const FormButtons: React.FC<{ editing: boolean; saving: boolean; onCancel: () => void }> = ({ editing, saving, onCancel }) => {
  const { t } = useTranslation();
  return (
    <div className="flex gap-2 justify-end mt-3">
      <button type="button" onClick={onCancel} className="px-3 py-2 text-sm rounded border border-gray-300 text-gray-700 bg-white">
        {editing ? t('common.cancel', 'Cancel') : t('projectCrew.board.done')}
      </button>
      <button type="submit" disabled={saving} className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 inline-flex items-center gap-1">
        {editing ? t('projectCrew.actions.save') : <><Plus className="w-4 h-4" aria-hidden="true" />{t('projectCrew.actions.add')}</>}
      </button>
    </div>
  );
};

function badEmail(who: WhoChoice | null): boolean {
  return who?.type === 'new' && !!who.email && !/^\S+@\S+\.\S+$/.test(who.email.trim());
}

// Crew: Department ▾ · Position ▾ · Who · Add. "Other…" in either dropdown = type your own.
const FIXED = 'fixed:';
// fixedDepartments: a department head may only add roles to the departments they head,
// named exactly as on the sheet (so the stored name keeps matching their permission).
const PositionForm: React.FC<FormProps & { initial?: ProjectPosition; counts: Map<string, number>; fixedDepartments?: string[] }> = ({
  initial, counts, people, positionsByPerson, ownerUid, ownerName, ownerPhoto, focusWho, lang, onSave, onCancel, fixedDepartments
}) => {
  const { t } = useTranslation();
  const fixed = fixedDepartments && fixedDepartments.length ? fixedDepartments : null;
  const startFixed = fixed ? Math.max(0, initial ? fixed.findIndex(d => norm(d) === norm(initial.department)) : (fixed.length === 1 ? 0 : -1)) : -1;
  const startDept = initial ? CREW_CATALOG.find(d => matchesLabel(d.label, initial.department || '')) : undefined;
  const startPos = startDept && initial ? startDept.positions.find(p => matchesLabel(p.label, initial.title)) : undefined;
  const [deptId, setDeptId] = useState(fixed
    ? (startFixed >= 0 && (initial || fixed.length === 1) ? `${FIXED}${startFixed}` : '')
    : (initial ? (startDept ? startDept.id : OTHER) : ''));
  const [deptText, setDeptText] = useState(initial && !startDept ? initial.department || '' : '');
  const [posId, setPosId] = useState(initial ? (startPos ? startPos.id : OTHER) : '');
  const [posText, setPosText] = useState(initial && !startPos ? initial.title : '');
  const whoState = useWho(initial, people);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const posRef = React.useRef<HTMLSelectElement>(null);

  const fixedName = fixed && deptId.startsWith(FIXED) ? fixed[Number(deptId.slice(FIXED.length))] || '' : '';
  // A fixed department still gets its catalog roles when it matches a catalog department.
  const deptIndex = fixedName
    ? POSITION_CATALOG.findIndex(d => d.kind === 'crew' && matchesLabel(d.label, fixedName))
    : POSITION_CATALOG.findIndex(d => d.id === deptId);
  const dept = deptIndex >= 0 ? POSITION_CATALOG[deptIndex] : undefined;
  const posIndex = dept ? dept.positions.findIndex(p => p.id === posId) : -1;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const department = fixedName || (dept ? dept.label[lang] : deptText.trim());
    const title = posIndex >= 0 ? dept!.positions[posIndex].label[lang] : posText.trim();
    if (!department) { setError(t('projectCrew.errors.departmentRequired')); return; }
    if (!title) { setError(t('projectCrew.errors.roleRequired')); return; }
    const who = whoState.final();
    if (badEmail(who)) { setError(t('projectCrew.errors.badEmail')); return; }
    // Catalog positions sort in call-sheet order; custom ones go to the end of their department.
    const order = !initial && dept ? deptIndex * 100 + (posIndex >= 0 ? posIndex : 99) : undefined;
    setSaving(true);
    try {
      await onSave({ kind: 'crew', department, title, ...(order !== undefined ? { order } : {}) }, who);
      if (!initial) {
        // Keep the department for fast entry of the next position.
        setPosId(''); setPosText(''); whoState.reset();
        setTimeout(() => posRef.current?.focus(), 0);
      }
    } catch (err) {
      setError(errorMessage(err, t('projectCrew.errors.saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="p-4 bg-gray-50 rounded-lg border border-gray-200">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)] gap-3 items-start">
        <div>
          <label className={labelClass} htmlFor="crew-dept">{t('projectCrew.fields.department')}</label>
          <select id="crew-dept" className={fieldClass} value={deptId} autoFocus={!initial}
            onChange={e => { setDeptId(e.target.value); setPosId(''); setPosText(''); setError(''); }}>
            <option value="">{t('projectCrew.choose')}</option>
            {fixed ? fixed.map((d, i) => <option key={d} value={`${FIXED}${i}`}>{d}</option>) : (
              <>
                {CREW_CATALOG.map(d => <option key={d.id} value={d.id}>{d.label[lang]}</option>)}
                <option value={OTHER}>{t('projectCrew.other')}</option>
              </>
            )}
          </select>
          {deptId === OTHER && (
            <input className={`${fieldClass} mt-2`} value={deptText} onChange={e => { setDeptText(e.target.value); setError(''); }}
              maxLength={80} placeholder={t('projectCrew.typeDepartment')} aria-label={t('projectCrew.typeDepartment')} autoFocus />
          )}
        </div>
        <div>
          <label className={labelClass} htmlFor="crew-pos">{t('projectCrew.fields.role')}</label>
          {dept ? (
            <select id="crew-pos" ref={posRef} className={fieldClass} value={posId} onChange={e => { setPosId(e.target.value); setError(''); }}>
              <option value="">{t('projectCrew.choose')}</option>
              {dept.positions.map(p => (
                <option key={p.id} value={p.id}>{p.label[lang]}{counts.get(p.id) ? ` ✓${counts.get(p.id)! > 1 ? ` ×${counts.get(p.id)}` : ''}` : ''}</option>
              ))}
              <option value={OTHER}>{t('projectCrew.other')}</option>
            </select>
          ) : (
            <input id="crew-pos" className={fieldClass} value={posText} disabled={!deptId}
              onChange={e => { setPosText(e.target.value); setPosId(OTHER); setError(''); }} maxLength={120}
              placeholder={deptId ? t('projectCrew.typeRole') : t('projectCrew.pickDepartmentFirst')} />
          )}
          {dept && posId === OTHER && (
            <input className={`${fieldClass} mt-2`} value={posText} onChange={e => { setPosText(e.target.value); setError(''); }}
              maxLength={120} placeholder={t('projectCrew.typeRole')} aria-label={t('projectCrew.typeRole')} autoFocus />
          )}
        </div>
        <div className="md:col-span-2 lg:col-span-1">
          <span className={labelClass}>{t('projectCrew.fields.assignee')}</span>
          <WhoPicker key={whoState.whoKey} value={whoState.who} onChange={w => { whoState.setWho(w); setError(''); }} people={people}
            positionsByPerson={positionsByPerson} ownerUid={ownerUid} ownerName={ownerName} ownerPhoto={ownerPhoto}
            autoFocus={focusWho} onTextChange={whoState.setWhoText} />
        </div>
      </div>
      {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
      <FormButtons editing={!!initial} saving={saving} onCancel={onCancel} />
    </form>
  );
};

// Cast: Character · Actor (Who) · optional role type. Only the character is required.
const CastForm: React.FC<FormProps & { initial?: ProjectPosition }> = ({
  initial, people, positionsByPerson, ownerUid, ownerName, ownerPhoto, focusWho, lang, onSave, onCancel
}) => {
  const { t } = useTranslation();
  const startType = initial ? CAST_TYPES.find(p => matchesLabel(p.label, initial.department || '')) : undefined;
  const [character, setCharacter] = useState(initial?.title || '');
  const [typeId, setTypeId] = useState(startType ? startType.id : (initial?.department ? OTHER : ''));
  const [typeText, setTypeText] = useState(initial && !startType ? initial.department || '' : '');
  const whoState = useWho(initial, people);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const characterRef = React.useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!character.trim()) { setError(t('projectCrew.errors.characterRequired')); return; }
    const who = whoState.final();
    if (badEmail(who)) { setError(t('projectCrew.errors.badEmail')); return; }
    const type = CAST_TYPES.find(p => p.id === typeId);
    const department = type ? type.label[lang] : typeId === OTHER ? typeText.trim() : '';
    setSaving(true);
    try {
      await onSave({ kind: 'cast', department, title: character.trim() }, who);
      if (!initial) {
        setCharacter(''); whoState.reset();
        setTimeout(() => characterRef.current?.focus(), 0);
      }
    } catch (err) {
      setError(errorMessage(err, t('projectCrew.errors.saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="p-4 bg-gray-50 rounded-lg border border-gray-200">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,0.8fr)] gap-3 items-start">
        <div>
          <label className={labelClass} htmlFor="cast-character">{t('projectCrew.fields.character')}</label>
          <input id="cast-character" ref={characterRef} className={fieldClass} value={character} autoFocus={!focusWho}
            onChange={e => { setCharacter(e.target.value); setError(''); }} maxLength={120}
            placeholder={t('projectCrew.fields.characterPlaceholder')} />
        </div>
        <div>
          <span className={labelClass}>{t('projectCrew.fields.actor')}</span>
          <WhoPicker key={whoState.whoKey} value={whoState.who} onChange={w => { whoState.setWho(w); setError(''); }} people={people}
            positionsByPerson={positionsByPerson} ownerUid={ownerUid} ownerName={ownerName} ownerPhoto={ownerPhoto}
            autoFocus={focusWho} onTextChange={whoState.setWhoText} />
        </div>
        <div>
          <label className={labelClass} htmlFor="cast-type">{t('projectCrew.fields.castTypeOptional')}</label>
          <select id="cast-type" className={fieldClass} value={typeId} onChange={e => setTypeId(e.target.value)}>
            <option value="">—</option>
            {CAST_TYPES.map(p => <option key={p.id} value={p.id}>{p.label[lang]}</option>)}
            <option value={OTHER}>{t('projectCrew.other')}</option>
          </select>
          {typeId === OTHER && (
            <input className={`${fieldClass} mt-2`} value={typeText} onChange={e => setTypeText(e.target.value)} maxLength={80}
              aria-label={t('projectCrew.fields.castTypeOptional')} autoFocus />
          )}
        </div>
      </div>
      {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
      <FormButtons editing={!!initial} saving={saving} onCancel={onCancel} />
    </form>
  );
};

// Invite a person: choose the account (if any), how to send (app and/or email), and an
// optional note. People without an account can only be invited by email.
const InviteDialog: React.FC<{
  person: ProjectPerson;
  ownerUid: string;
  onSend: (options: InviteOptions, emailForPlaceholder?: string) => Promise<InviteResult>;
  // Owner only: make them an editor when they accept.
  editorChoice?: { initial: boolean; onSet: (editor: boolean) => Promise<void> };
  // "Link account": open on the member search; allow linking without inviting yet.
  linkMode?: boolean;
  onLinkOnly?: (uid: string) => Promise<void>;
  onClose: () => void;
}> = ({ person, ownerUid, onSend, onClose, editorChoice, linkMode, onLinkOnly }) => {
  const { t } = useTranslation();
  const knownUid = person.invitedUid || person.candidateUid || person.matchedUid || '';
  const [accountUid, setAccountUid] = useState(knownUid);
  const [account, setAccount] = useState<CrewSearchResult | null>(null);
  const [searching, setSearching] = useState(!!linkMode);
  const [queryText, setQueryText] = useState(person.name);
  const [results, setResults] = useState<CrewSearchResult[]>([]);
  const [email, setEmail] = useState(person.email || person.invitedEmail || '');
  // Resending: start from how it went last time (email again only if it was emailed).
  const resending = person.linkState === 'invited';
  const [viaApp, setViaApp] = useState(true);
  const [viaEmail, setViaEmail] = useState(!knownUid || (resending && !!person.lastInviteEmailAt));
  const [message, setMessage] = useState('');
  const [asEditor, setAsEditor] = useState(!!editorChoice?.initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  useEffect(() => {
    if (!accountUid) { setAccount(null); return; }
    fetchCrewProfilesByIds([accountUid]).then(([p]) => setAccount(p || null)).catch(() => setAccount(null));
  }, [accountUid]);

  useEffect(() => {
    if (!searching) return;
    const q = queryText.trim();
    if (q.length < 2) { setResults([]); return; }
    const timer = setTimeout(() => {
      searchCrewProfiles(q, { excludeUid: ownerUid }).then(setResults).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [queryText, ownerUid, searching]);

  const hasAccount = !!accountUid;
  const app = hasAccount && viaApp;
  const sendEmail = viaEmail || !hasAccount;

  const send = async () => {
    setError('');
    if (!app && !sendEmail) { setError(t('projectCrew.inviteDialog.errors.noChannel')); return; }
    if (!hasAccount && !/^\S+@\S+\.\S+$/.test(email.trim())) { setError(t('projectCrew.inviteDialog.errors.needEmail')); return; }
    setBusy(true);
    try {
      const res = await onSend(
        { uid: accountUid || undefined, app, email: sendEmail, message: message.trim() || undefined },
        hasAccount ? undefined : email.trim()
      );
      if (editorChoice && res.status !== 'not_sent' && asEditor !== editorChoice.initial) {
        await editorChoice.onSet(asEditor);
      }
      const emailNote = res.email === 'sent' ? 'emailSent' : res.email === 'throttled' ? 'emailThrottled'
        : res.email === 'failed' ? 'emailFailed' : '';
      if (res.status === 'not_sent') {
        // Nobody to reach in the app and the email didn't go out: nothing was recorded.
        setError(t(`projectCrew.inviteDialog.result.${emailNote || 'emailFailed'}`));
        return;
      }
      setResult([
        t(app ? 'projectCrew.inviteDialog.result.app' : 'projectCrew.inviteDialog.result.recorded'),
        emailNote ? t(`projectCrew.inviteDialog.result.${emailNote}`) : ''
      ].filter(Boolean).join(' '));
    } catch (err) {
      setError(errorMessage(err, t('projectCrew.errors.inviteFailed')));
    } finally {
      setBusy(false);
    }
  };

  const box = 'p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-4';
  if (result) {
    return (
      <div className={box} role="status">
        <p className="text-sm text-gray-900">{result}</p>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="px-3 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700">{t('projectCrew.board.done')}</button>
        </div>
      </div>
    );
  }

  return (
    <div className={box}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-gray-900">
            {t(linkMode ? 'projectCrew.inviteDialog.linkTitle' : resending ? 'projectCrew.inviteDialog.resendTitle' : 'projectCrew.inviteDialog.title', { name: person.name })}
          </p>
          {resending && (
            <p className="text-xs text-gray-500 mt-0.5">
              {[
                person.invitedAt ? t('projectCrew.inviteDialog.lastInvited', { date: person.invitedAt.toDate().toLocaleDateString(), how: t(person.invitedUid ? 'projectCrew.inviteDialog.howApp' : 'projectCrew.inviteDialog.howEmail') }) : '',
                person.lastInviteEmailAt ? t('projectCrew.inviteDialog.lastEmailed', { date: person.lastInviteEmailAt.toDate().toLocaleString() }) : ''
              ].filter(Boolean).join(' ')}
              {' '}{t('projectCrew.inviteDialog.resendHint')}
            </p>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label={t('common.close', 'Close')} className="text-gray-400 hover:text-gray-600"><X className="w-4 h-4" /></button>
      </div>

      {/* Who receives it */}
      {searching ? (
        <div className="space-y-2">
          <input className={fieldClass} value={queryText} autoFocus onChange={e => setQueryText(e.target.value)}
            placeholder={t('projectCrew.searchPlaceholder')} aria-label={t('projectCrew.searchPlaceholder')} />
          <ul className="max-h-56 overflow-y-auto divide-y divide-gray-100 bg-white rounded border border-gray-200">
            {results.map(r => (
              <li key={r.id}>
                <button type="button" onClick={() => { setAccountUid(r.id); setSearching(false); setViaApp(true); setViaEmail(false); }}
                  className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-gray-50">
                  <CrewAvatar size="sm" name={r.name} state="linked" photo={r.avatar} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-gray-900 truncate">{r.name}</span>
                    <span className="block text-xs text-gray-500 truncate">{r.role}</span>
                  </span>
                </button>
              </li>
            ))}
            {queryText.trim().length >= 2 && results.length === 0 && (
              <li className="px-3 py-2 text-xs text-gray-500">{t('projectCrew.inviteDialog.noMatch')}</li>
            )}
          </ul>
          <button type="button" onClick={() => setSearching(false)} className="text-sm text-blue-700 hover:underline">{t('common.cancel', 'Cancel')}</button>
        </div>
      ) : hasAccount ? (
        <div className="flex items-center gap-3 p-2 rounded border border-gray-200 bg-white">
          <CrewAvatar size="sm" name={account?.name || person.name} state="linked" photo={account?.avatar} />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-gray-900 truncate">{account?.name || person.name}</p>
            <p className="text-xs text-gray-500">{t('projectCrew.inviteDialog.onSite')}</p>
          </div>
          <button type="button" onClick={() => setSearching(true)} className="text-sm text-blue-700 hover:underline">{t('projectCrew.inviteDialog.change')}</button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-gray-500">{t('projectCrew.inviteDialog.notOnSite')}</p>
          <label className={labelClass}>{t('projectCrew.fields.email')}
            <input type="email" className={`${fieldClass} mt-1`} value={email} onChange={e => { setEmail(e.target.value); setError(''); }}
              maxLength={254} placeholder="ana@example.com" />
          </label>
          <button type="button" onClick={() => setSearching(true)} className="text-sm text-blue-700 hover:underline">{t('projectCrew.inviteDialog.findAccount')}</button>
        </div>
      )}

      {/* How */}
      {!searching && (
        <>
          <fieldset className="space-y-2">
            <legend className="text-sm text-gray-700 mb-1">{t('projectCrew.inviteDialog.how')}</legend>
            <label className={`flex items-start gap-2 text-sm ${hasAccount ? 'text-gray-900' : 'text-gray-400'}`}>
              <input type="checkbox" className="mt-0.5" checked={app} disabled={!hasAccount} onChange={e => setViaApp(e.target.checked)} />
              <span>{t('projectCrew.inviteDialog.viaApp')}
                {!hasAccount && <span className="block text-xs">{t('projectCrew.inviteDialog.viaAppNeedsAccount')}</span>}
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-900">
              <input type="checkbox" className="mt-0.5" checked={sendEmail} disabled={!hasAccount} onChange={e => setViaEmail(e.target.checked)} />
              <span>{t(hasAccount ? 'projectCrew.inviteDialog.viaEmailAccount' : 'projectCrew.inviteDialog.viaEmailAddress')}</span>
            </label>
          </fieldset>
          {editorChoice && (
            <label className="flex items-start gap-2 text-sm text-gray-900">
              <input type="checkbox" className="mt-0.5" checked={asEditor} onChange={e => setAsEditor(e.target.checked)} />
              <span>{t('projectCrew.inviteDialog.asEditor')}
                <span className="block text-xs text-gray-500">{t('projectCrew.editorOnAcceptHint')}</span>
              </span>
            </label>
          )}
          <label className={labelClass}>{t('projectCrew.inviteDialog.message')}
            <textarea className="mt-1 w-full border rounded px-3 py-2 text-gray-900 bg-white" rows={2} maxLength={500}
              value={message} onChange={e => setMessage(e.target.value)} placeholder={t('projectCrew.inviteDialog.messagePlaceholder')} />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-3 py-2 text-sm rounded border border-gray-300 text-gray-700 bg-white">{t('common.cancel', 'Cancel')}</button>
            {onLinkOnly && hasAccount && accountUid !== (person.candidateUid || '') && person.linkState !== 'invited' && (
              <button type="button" disabled={busy} onClick={async () => {
                setBusy(true); setError('');
                try { await onLinkOnly(accountUid); setResult(t('projectCrew.inviteDialog.result.linked', { name: account?.name || person.name })); }
                catch (err) { setError(errorMessage(err, t('projectCrew.errors.saveFailed'))); }
                finally { setBusy(false); }
              }} className="px-3 py-2 text-sm rounded border border-blue-300 text-blue-700 bg-white hover:bg-blue-50">
                {t('projectCrew.inviteDialog.linkOnly')}
              </button>
            )}
            <button type="button" disabled={busy} onClick={send} className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 inline-flex items-center gap-1">
              <Mail className="w-4 h-4" aria-hidden="true" />{t('projectCrew.inviteDialog.send')}
            </button>
          </div>
        </>
      )}
    </div>
  );
};

// Shortlist ("boneyard") for one position: options you're weighing before deciding.
// Options are placeholders: never invited and never shown outside the owner/editors.
const ShortlistPanel: React.FC<{
  position: ProjectPosition;
  candidates: ProjectCandidate[];
  peopleById: Record<string, ProjectPerson>;
  people: ProjectPerson[];
  positionsByPerson: Record<string, string[]>;
  ownerUid: string;
  ownerName: string;
  ownerPhoto?: string;
  onAdd: (who: WhoChoice, note: string) => Promise<void>;
  onChoose: (candidate: ProjectCandidate, confirm: boolean) => Promise<void>;
  onRemove: (candidate: ProjectCandidate) => Promise<void>;
  onNote: (candidate: ProjectCandidate, note: string) => Promise<void>;
}> = ({ position, candidates, peopleById, people, positionsByPerson, ownerUid, ownerName, ownerPhoto, onAdd, onChoose, onRemove, onNote }) => {
  const { t } = useTranslation();
  const whoState = useWho(undefined, people);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const who = whoState.final();
    if (!who) { setError(t('projectCrew.shortlist.nameRequired')); return; }
    setBusy(true); setError('');
    try {
      await onAdd(who, note);
      setNote(''); whoState.reset();
    } catch (err) {
      setError(errorMessage(err, t('projectCrew.errors.saveFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 ml-12 p-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 space-y-2">
      <p className="text-xs text-gray-500">{t(position.kind === 'cast' ? 'projectCrew.shortlist.hintCast' : 'projectCrew.shortlist.hint', { title: position.title })}</p>
      {candidates.length > 0 && (
        <ul className="divide-y divide-gray-200">
          {candidates.map(candidate => {
            const person = peopleById[candidate.personId];
            if (!person) return null;
            return (
              <li key={candidate.id} className="flex flex-wrap items-center gap-2 py-2">
                <CrewAvatar size="sm" name={person.name} state={person.linkState === 'linked' ? 'linked' : 'unlinked'} />
                <span className="text-sm text-gray-900 min-w-[8rem]">{person.name}</span>
                <input className="flex-1 min-w-[10rem] h-8 border rounded px-2 text-sm text-gray-900 bg-white" defaultValue={candidate.note || ''}
                  maxLength={500} placeholder={t('projectCrew.shortlist.notePlaceholder')} aria-label={t('projectCrew.shortlist.note')}
                  onBlur={e => { if (e.target.value !== (candidate.note || '')) onNote(candidate, e.target.value); }} />
                <button type="button" onClick={() => onChoose(candidate, false)} title={t('projectCrew.shortlist.chooseHint')}
                  className="px-2.5 py-1 text-xs rounded border border-blue-300 text-blue-700 bg-white hover:bg-blue-50">{t('projectCrew.shortlist.choose')}</button>
                {person.linkState !== 'linked' && (
                  <button type="button" onClick={() => onChoose(candidate, true)} title={t('projectCrew.shortlist.chooseConfirmHint')}
                    className="px-2.5 py-1 text-xs rounded bg-blue-600 text-white hover:bg-blue-700">{t('projectCrew.shortlist.chooseConfirm')}</button>
                )}
                <button type="button" onClick={() => onRemove(candidate)} aria-label={t('projectCrew.shortlist.remove', { name: person.name })}
                  className="p-1 text-gray-400 hover:text-red-600"><X className="w-4 h-4" /></button>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={add} className="grid grid-cols-1 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] gap-2 items-start">
        <WhoPicker key={whoState.whoKey} value={whoState.who} onChange={w => { whoState.setWho(w); setError(''); }} people={people}
          positionsByPerson={positionsByPerson} ownerUid={ownerUid} ownerName={ownerName} ownerPhoto={ownerPhoto}
          onTextChange={whoState.setWhoText} />
        <input className="h-10 border rounded px-3 text-sm text-gray-900 bg-white" value={note} onChange={e => setNote(e.target.value)}
          maxLength={500} placeholder={t('projectCrew.shortlist.notePlaceholder')} aria-label={t('projectCrew.shortlist.note')} />
        <button type="submit" disabled={busy} className="h-10 px-3 text-sm rounded border border-blue-300 text-blue-700 bg-white hover:bg-blue-50 inline-flex items-center gap-1">
          <Plus className="w-4 h-4" aria-hidden="true" />{t('projectCrew.shortlist.add')}
        </button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
};

// --- Main --------------------------------------------------------------------------------


// "⋯" menu for a crew row: secondary actions live here so each row shows only its status
// and one main button.
export interface RowMenuItem { label: string; onSelect: () => void; danger?: boolean; checked?: boolean }
export const RowMenu: React.FC<{ items: RowMenuItem[]; label: string }> = ({ items, label }) => {
  const [open, setOpen] = useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  if (items.length === 0) return null;
  return (
    <div className="relative" ref={ref}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label}
        onClick={() => setOpen(o => !o)}
        className="p-1.5 rounded border border-transparent text-gray-500 hover:bg-gray-100 hover:text-gray-800">
        <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 min-w-[13rem] rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
          {items.map((item, i) => (
            <button key={`${item.label}-${i}`} type="button" role="menuitem"
              onClick={() => { setOpen(false); item.onSelect(); }}
              className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm ${item.danger ? 'text-red-700 hover:bg-red-50' : 'text-gray-800 hover:bg-gray-50'}`}>
              <span>{item.label}</span>
              {item.checked && <span aria-hidden="true" className="text-violet-700">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// Department chips: All, each department, Cast. Used by the crew view and Manage.
const DepartmentFilter: React.FC<{
  options: Array<{ key: string; label: string; count: number }>;
  value: string;
  onChange: (key: string) => void;
}> = ({ options, value, onChange }) => {
  const { t } = useTranslation();
  if (options.length < 2) return null;
  const chip = (key: string, label: string, count?: number) => (
    <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
      className={`px-2.5 py-0.5 text-xs rounded-full border transition-colors ${value === key ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'}`}>
      {label}{count !== undefined && <span className={`ml-1 ${value === key ? 'text-gray-300' : 'text-gray-400'}`}>{count}</span>}
    </button>
  );
  return (
    <div className="flex flex-wrap gap-1.5 mb-5" role="group" aria-label={t('projectCrew.view.filterLabel')}>
      {chip('', t('projectCrew.view.allDepartments'))}
      {options.map(o => chip(o.key, o.label, o.count))}
    </div>
  );
};

// The crew as anyone sees it: confirmed people by name, unconfirmed roles as pending,
// grouped by department, with a filter to focus on one department.
export interface DirectoryEntry { key: string; uid?: string; name?: string; photo?: string; title: string; department: string; kind: PositionKind; pending?: boolean; confirmed?: boolean; order: number }
export const CrewDirectory: React.FC<{ entries: DirectoryEntry[] }> = ({ entries }) => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('');
  const [scope, setScope] = useState<'all' | PositionKind>('all');
  const hasCrew = entries.some(e => e.kind === 'crew');
  const hasCast = entries.some(e => e.kind === 'cast');
  const groups = useMemo(() => {
    const map = new Map<string, { key: string; label: string; items: DirectoryEntry[]; order: number }>();
    [...entries].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'crew' ? -1 : 1) || a.order - b.order).forEach(e => {
      const key = e.kind === 'cast' ? CAST_DEPARTMENT_KEY : (e.department || '').trim().toLowerCase() || '__other';
      const label = e.kind === 'cast' ? t('projectCrew.kind.cast') : (e.department || t('projectCrew.otherDepartment'));
      if (!map.has(key)) map.set(key, { key, label, items: [], order: map.size });
      map.get(key)!.items.push(e);
    });
    return Array.from(map.values());
  }, [entries, t]);
  // Crew and cast / Crew / Cast, then department chips within that.
  const inScope = groups.filter(g => scope === 'all' || (scope === 'cast' ? g.key === CAST_DEPARTMENT_KEY : g.key !== CAST_DEPARTMENT_KEY));
  const activeFilter = inScope.some(g => g.key === filter) ? filter : '';
  const shown = activeFilter ? inScope.filter(g => g.key === activeFilter) : inScope;
  if (entries.length === 0) return <p className="text-sm text-gray-500 py-4 text-center">{t('projectCrew.view.empty')}</p>;
  return (
    <div>
      {hasCrew && hasCast && (
        <div className="inline-flex rounded-lg border border-gray-200 p-0.5 mb-3" role="group" aria-label={t('projectCrew.view.scopeLabel')}>
          {(['all', 'crew', 'cast'] as const).map(k => (
            <button key={k} type="button" aria-pressed={scope === k} onClick={() => { setScope(k); setFilter(''); }}
              className={`px-3 py-1 text-sm rounded-md ${scope === k ? 'bg-gray-100 text-gray-900 font-medium' : 'text-gray-600 hover:text-gray-900'}`}>
              {t(`projectCrew.view.scope.${k}`)}
            </button>
          ))}
        </div>
      )}
      <DepartmentFilter options={inScope.map(g => ({ key: g.key, label: g.label, count: g.items.length }))}
        value={activeFilter} onChange={setFilter} />
      <div className="space-y-6">
        {shown.map(g => (
          <div key={g.key}>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{g.label}</h4>
            <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {g.items.map(e => (
                <li key={e.key} className="flex items-center gap-3 rounded-lg border border-gray-100 bg-gray-50/60 px-3 py-2.5">
                  {e.pending ? <CrewAvatar name="" state="unlinked" />
                    : e.confirmed ? <CrewAvatar name={e.name} state="unlinked" confirmed />
                    : <CrewAvatar name={e.name} state="linked" photo={e.photo} />}
                  <div className="min-w-0">
                    {e.pending ? (
                      <p className="text-sm text-gray-500 italic">{t('projectCrew.pendingConfirmation')}</p>
                    ) : e.uid ? (
                      <Link to={`/resume/${e.uid}`} className="block truncate text-sm font-medium text-gray-900 hover:underline">{e.name}</Link>
                    ) : (
                      <p className="truncate text-sm font-medium text-gray-900">{e.name}</p>
                    )}
                    <p className="truncate text-xs text-gray-500">{e.kind === 'cast' ? t('projectCrew.asCharacter', { character: e.title }) : e.title}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
};

// Owner/editors choose which departments an accepted crew member heads.
const DepartmentHeadPicker: React.FC<{
  options: Array<{ key: string; label: string }>;
  initial: string[];
  onSave: (keys: string[]) => Promise<void>;
  onClose: () => void;
}> = ({ options, initial, onSave, onClose }) => {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string[]>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const toggle = (key: string) => setSelected(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
  const save = async () => {
    setSaving(true); setError('');
    try { await onSave(selected); onClose(); } catch (err) { setError(errorMessage(err, t('projectCrew.errors.saveFailed'))); } finally { setSaving(false); }
  };
  return (
    <div className="mt-2 p-3 bg-gray-50 border border-gray-200 rounded-lg">
      <p className="text-sm font-medium text-gray-900">{t('projectCrew.departmentHead.pickTitle')}</p>
      <p className="text-xs text-gray-500 mb-2">{t('projectCrew.departmentHead.pickHint')}</p>
      {options.length === 0 ? (
        <p className="text-sm text-gray-500">{t('projectCrew.departmentHead.noDepartments')}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {options.map(o => (
            <label key={o.key} className="inline-flex items-center gap-1.5 px-2.5 py-1 text-sm border border-gray-300 rounded-full bg-white cursor-pointer">
              <input type="checkbox" checked={selected.includes(o.key)} onChange={() => toggle(o.key)} />{o.label}
            </label>
          ))}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700 mt-2">{error}</p>}
      <div className="flex justify-end gap-2 mt-3">
        <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm rounded border border-gray-300 text-gray-700 hover:bg-gray-100">{t('projectCrew.actions.cancel')}</button>
        <button type="button" onClick={save} disabled={saving} className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">{t('projectCrew.actions.save')}</button>
      </div>
    </div>
  );
};

const ProjectCrewCast: React.FC<ProjectCrewCastProps> = ({ project, onAccessChanged }) => {
  const { t, i18n } = useTranslation();
  const lang = langOf(i18n.language);
  const { currentUser } = useAuth();
  const uid = currentUser?.uid || '';
  const isOwner = !!uid && uid === project.owner_uid;
  const editorIds = project.editorIds || [];
  // Owner, or a crew member the owner made an editor: both manage crew and cast.
  const canManage = isOwner || (!!uid && editorIds.includes(uid));
  const isCrew = !!uid && (project.crewMemberIds || []).includes(uid);
  const canSeeSheet = canManage || isCrew;
  const departmentHeads = useMemo(() => project.departmentHeads || {}, [project.departmentHeads]);
  // Department head: manages roles, people and invites in their departments only.
  const myHeadDepartments = useMemo(() => (isCrew && !canManage ? departmentHeads[uid] || [] : []), [isCrew, canManage, departmentHeads, uid]);
  const isHead = myHeadDepartments.length > 0;
  const canManageAny = canManage || isHead;
  const canManagePosition = useCallback(
    (p: { kind?: string; department?: string }) => canManage || myHeadDepartments.includes(departmentKeyOf(p)),
    [canManage, myHeadDepartments]
  );
  const [contactSheetOpen, setContactSheetOpen] = useState(false);
  // Managers switch between the crew as others see it and the management sheet.
  const [viewMode, setViewModeState] = useState<'view' | 'manage'>(() => {
    try { return localStorage.getItem('mfj.crewViewMode') === 'manage' ? 'manage' : 'view'; } catch { return 'view'; }
  });
  const setViewMode = (m: 'view' | 'manage') => {
    setViewModeState(m);
    try { localStorage.setItem('mfj.crewViewMode', m); } catch { /* storage off */ }
  };
  const [manageFilter, setManageFilter] = useState('');
  const [headPickerFor, setHeadPickerFor] = useState('');

  const [people, setPeople] = useState<ProjectPerson[]>([]);
  const [candidates, setCandidates] = useState<ProjectCandidate[]>([]);
  const [openShortlist, setOpenShortlist] = useState('');
  const [positions, setPositions] = useState<ProjectPosition[]>([]);
  const [profiles, setProfiles] = useState<Profiles>({});
  const [loading, setLoading] = useState(canSeeSheet);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<
    { type: 'none' } | { type: 'addCrew' } | { type: 'addCast' } | { type: 'editPosition'; id: string; assign?: boolean } |
    { type: 'editPerson'; id: string; at: string } | { type: 'invite'; id: string; at: string; link?: boolean }
  >({ type: 'none' });
  // Position board: chips add open positions in one click; the form is only for cast
  // (character name) and custom positions.
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<PositionKind>('crew');
  const [lastAddedId, setLastAddedId] = useState('');
  const [lastAddedPersonId, setLastAddedPersonId] = useState('');

  // Public credits change on the server (confirm, accept, assign): keep them live so the
  // crew view never shows a stale "pending confirmation".
  const [liveCredits, setLiveCredits] = useState<ProjectCredit[] | null>(null);
  useEffect(() => {
    setLiveCredits(null);
    return onSnapshot(doc(db, 'Projects', project.id), snap => {
      const credits = snap.data()?.credits;
      if (Array.isArray(credits)) setLiveCredits(credits as ProjectCredit[]);
    }, () => undefined);
  }, [project.id]);
  const credits = liveCredits ?? project.credits ?? [];

  useEffect(() => {
    if (!canSeeSheet) return;
    setLoading(true);
    const fail = (err: Error) => { console.error('[ProjectCrewCast]', err); setError(t('projectCrew.errors.loadFailed')); setLoading(false); };
    const unsubs = [subscribePositions(project.id, data => { setPositions(data); setLoading(false); }, fail)];
    if (canManageAny) {
      unsubs.push(subscribePeople(project.id, setPeople, fail));
      unsubs.push(subscribeCandidates(project.id, setCandidates, fail));
    }
    return () => unsubs.forEach(u => u());
  }, [project.id, canManageAny, canSeeSheet, t]);

  // Resolve photos/names for linked accounts (sheet) or credited accounts (public view).
  const linkedUids = useMemo(() => {
    const ids = canSeeSheet
      ? positions.map(p => p.assigneeUid).filter(Boolean) as string[]
      : credits.map(c => c.uid).filter(Boolean);
    return Array.from(new Set(ids)).sort();
  }, [canSeeSheet, positions, credits]);

  useEffect(() => {
    if (linkedUids.length === 0) return;
    let cancelled = false;
    const load = async (): Promise<CrewSearchResult[]> => {
      if (uid) return fetchCrewProfilesByIds(linkedUids);
      // Signed-out visitors can read published profiles only.
      const snaps = await Promise.all(linkedUids.map(id => getDoc(doc(db, 'crewProfiles', id)).catch(() => null)));
      return snaps.flatMap(s => {
        if (!s?.exists()) return [];
        const d = s.data() as Record<string, any>;
        return [{ id: s.id, name: d.name || d.displayName || '', email: '', avatar: d.profileImageUrl || d.avatarUrl }];
      });
    };
    load().then(list => {
      if (cancelled) return;
      setProfiles(prev => ({ ...prev, ...Object.fromEntries(list.map(p => [p.id, p])) }));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [linkedUids, uid]);

  const peopleById = useMemo(() => Object.fromEntries(people.map(p => [p.id, p])), [people]);
  const assignedIds = useMemo(() => new Set(positions.map(p => p.assigneeId).filter(Boolean)), [positions]);
  // People who are only shortlist options live in the shortlist, not in this list.
  const shortlistedIds = useMemo(() => new Set(candidates.map(c => c.personId)), [candidates]);
  const unassignedPeople = people.filter(p => !assignedIds.has(p.id) && !shortlistedIds.has(p.id));
  const candidatesByPosition = useMemo(() => {
    const map: Record<string, ProjectCandidate[]> = {};
    candidates.forEach(c => { (map[c.positionId] = map[c.positionId] || []).push(c); });
    return map;
  }, [candidates]);

  const run = useCallback(async (fn: () => Promise<unknown>, fallbackKey: string, after?: () => void) => {
    setError('');
    try { await fn(); after?.(); } catch (err) { setError(errorMessage(err, t(fallbackKey))); }
  }, [t]);

  const counts = useMemo(() => catalogCounts(positions), [positions]);

  const closeBoard = () => { setMode({ type: 'none' }); setNotice(''); setLastAddedId(''); };

  const ownerName = currentUser?.displayName || currentUser?.email?.split('@')[0] || t('projectCrew.who.meFallback');
  const ownerPhoto = currentUser?.photoURL || undefined;
  const positionsByPerson = useMemo(() => {
    const map: Record<string, string[]> = {};
    positions.forEach(p => { if (p.assigneeId) (map[p.assigneeId] = map[p.assigneeId] || []).push(p.title); });
    return map;
  }, [positions]);

  // Turn the name-box choice into a person id. Nobody is invited here: a picked member is
  // saved as a placeholder that remembers their account (candidateUid) so the Invite button
  // can target it later. "Me" links the owner straight away.
  const resolveWho = async (who: WhoChoice | null): Promise<{ assigneeId: string | null; linkSelf?: boolean; created?: boolean }> => {
    if (!who) return { assigneeId: null };
    if (who.type === 'existing') return { assigneeId: who.personId };
    if (who.type === 'new') return { assigneeId: await addPerson(project.id, uid, { name: who.name, email: who.email }), created: true };
    const targetUid = who.type === 'me' ? uid : who.uid;
    const already = people.find(p => p.linkedUid === targetUid || p.invitedUid === targetUid || p.candidateUid === targetUid);
    if (already) return { assigneeId: already.id };
    const personId = await addPerson(project.id, uid, { name: who.name, candidateUid: who.type === 'member' ? who.uid : null });
    return { assigneeId: personId, linkSelf: who.type === 'me', created: who.type === 'member' };
  };

  // Save a typed email onto a placeholder first (the server sends to the stored address).
  const sendInvite = async (person: ProjectPerson, options: InviteOptions, email?: string): Promise<InviteResult> => {
    if (email && email !== (person.email || '')) {
      // Department heads can only edit people they added; otherwise the server stores it.
      if (!canManage && person.createdBy !== uid) {
        return invitePerson(project.id, person.id, { ...options, address: email });
      }
      await updatePerson(project.id, person.id, { name: person.name, email, phone: person.phone, notes: person.notes });
    }
    const res = await invitePerson(project.id, person.id, options);
    return res;
  };

  const savePosition = async (input: PositionInput, who: WhoChoice | null, positionId?: string) => {
    const { assigneeId, linkSelf, created } = await resolveWho(who);
    const savedTitle = input.title;
    if (positionId) {
      await updatePosition(project.id, positionId, { ...input, assigneeId });
      setMode({ type: 'none' });
    } else {
      const id = await addPosition(project.id, uid, { ...input, assigneeId });
      setLastAddedId(id);
      setLastAddedPersonId(created && assigneeId ? assigneeId : '');
    }
    if (assigneeId && linkSelf) {
      // The owner already has access, so no page reload (it would close the add row).
      await invitePerson(project.id, assigneeId, { uid, app: true, email: false });
    }
    setNotice(t(who && who.type !== 'me' ? 'projectCrew.board.addedPlaceholder' : 'projectCrew.board.added',
      { title: savedTitle, name: who?.name || '' }));
  };

  // A person only kept for a shortlist goes away with their last option.
  const dropIfOrphan = async (personId: string, exceptCandidateId: string) => {
    const person = people.find(p => p.id === personId);
    const stillUsed = positions.some(p => p.assigneeId === personId) ||
      candidates.some(c => c.personId === personId && c.id !== exceptCandidateId);
    // Department heads can only delete people they added themselves (rules).
    const mayDelete = canManage || person?.createdBy === uid;
    if (person && mayDelete && !stillUsed && (person.linkState === 'unlinked' || person.linkState === 'declined')) {
      await deletePerson(project.id, personId);
    }
  };

  const addShortlistOption = async (position: ProjectPosition, who: WhoChoice, note: string) => {
    const { assigneeId } = await resolveWho(who);
    if (!assigneeId) return;
    if (candidates.some(c => c.positionId === position.id && c.personId === assigneeId)) return;
    await addCandidate(project.id, uid, position.id, assigneeId, note);
  };

  // Choose an option: it becomes the position's person; whoever held it goes back to the shortlist.
  const chooseShortlistOption = (position: ProjectPosition, candidate: ProjectCandidate, confirm = false) => run(async () => {
    const chosen = peopleById[candidate.personId];
    const previous = position.assigneeId && position.assigneeId !== candidate.personId ? position.assigneeId : '';
    if (previous && !window.confirm(t('projectCrew.shortlist.confirmReplace', {
      current: peopleById[previous]?.name || position.assigneeName || '', name: chosen?.name || ''
    }))) return;
    await updatePosition(project.id, position.id, { assigneeId: candidate.personId });
    await removeCandidate(project.id, candidate.id);
    if (previous) await addCandidate(project.id, uid, position.id, previous, '');
    // "Pick and confirm": booked, so they show by name in the public crew right away.
    if (confirm && chosen && chosen.linkState !== 'linked' && !chosen.confirmed) {
      await setPersonConfirmed(project.id, chosen.id, true);
    }
    setOpenShortlist('');
  }, 'projectCrew.errors.saveFailed');

  const removeShortlistOption = (candidate: ProjectCandidate) => run(async () => {
    await removeCandidate(project.id, candidate.id);
    await dropIfOrphan(candidate.personId, candidate.id);
  }, 'projectCrew.errors.saveFailed');

  const undoLastAdd = () => {
    const id = lastAddedId;
    const personId = lastAddedPersonId;
    setLastAddedId('');
    setLastAddedPersonId('');
    setNotice('');
    if (!id) return;
    run(async () => {
      await deletePosition(project.id, id);
      // Also drop a person created in that same step, unless they hold another position.
      const holdsOther = positions.some(p => p.id !== id && p.assigneeId === personId);
      if (personId && !holdsOther) await deletePerson(project.id, personId);
    }, 'projectCrew.errors.saveFailed');
  };

  // --- The crew as anyone sees it (public credits) ---
  // Accepted people by name; assigned-but-unconfirmed roles only as "pending confirmation".
  const directoryEntries: DirectoryEntry[] = credits
    .filter(c => c.pending || (c.confirmed && c.name) || profiles[c.uid]?.name)
    .map((c, i) => {
      const confirmedOffSite = !!c.confirmed && !c.uid && !!c.name;
      return {
        key: `${c.uid || (confirmedOffSite ? 'confirmed' : 'pending')}-${c.title}-${i}`,
        uid: c.pending || confirmedOffSite ? undefined : c.uid,
        name: confirmedOffSite ? c.name : c.pending ? undefined : profiles[c.uid]?.name,
        photo: c.pending || confirmedOffSite ? undefined : profiles[c.uid]?.avatar,
        title: c.title, department: c.department, kind: c.kind, pending: !!c.pending && !confirmedOffSite,
        confirmed: confirmedOffSite, order: c.order
      };
    });
  const myPosition = uid ? positions.find(p => p.assigneeUid === uid && p.assigneeId) : undefined;

  if (!canSeeSheet || (!canManageAny)) {
    if (!canSeeSheet && directoryEntries.length === 0) {
      return uid ? <ProjectInviteBanner projectId={project.id} onAccepted={onAccessChanged} standalone /> : null;
    }
    return (
      <section className="bg-white rounded-lg border border-gray-200 p-6" aria-labelledby="crew-cast-heading">
        {uid && !isOwner && <ProjectInviteBanner projectId={project.id} onAccepted={onAccessChanged} />}
        <div className="flex items-center gap-2 mb-4">
          <Users className="w-5 h-5 text-gray-600" aria-hidden="true" />
          <h3 id="crew-cast-heading" className="text-lg font-semibold text-gray-900">{t('projectCrew.title')}</h3>
        </div>
        {error && <div role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>}
        {loading ? (
          <div className="space-y-3" aria-busy="true">{[1, 2, 3].map(i => <div key={i} className="h-12 bg-gray-100 rounded animate-pulse" />)}</div>
        ) : <CrewDirectory entries={directoryEntries} />}
        {canSeeSheet && myPosition && (
          <div className="mt-6 pt-4 border-t border-gray-100 text-right">
            <button type="button" onClick={() => {
              if (window.confirm(t('projectCrew.confirmLeave'))) {
                run(() => unlinkPerson(project.id, myPosition.assigneeId as string), 'projectCrew.errors.saveFailed', onAccessChanged);
              }
            }} className="text-sm text-gray-500 hover:text-gray-800 underline">{t('projectCrew.actions.leave')}</button>
          </div>
        )}
      </section>
    );
  }

  const sections: Array<{ key: string; label: string; items: ProjectPosition[] }> = [];
  const crew = positions.filter(p => p.kind !== 'cast');
  const departments = Array.from(new Set(crew.map(p => p.department || t('projectCrew.otherDepartment'))));
  departments.forEach(dep => sections.push({ key: `crew-${dep}`, label: dep, items: crew.filter(p => (p.department || t('projectCrew.otherDepartment')) === dep) }));
  const cast = positions.filter(p => p.kind === 'cast');

  const filled = positions.filter(p => p.assigneeId).length;

  // Departments on the sheet (as stored) keyed like the server/rules, plus Cast.
  const departmentOptions = (() => {
    const map = new Map<string, string>();
    crew.forEach(p => { const k = departmentKeyOf(p); if (k && !map.has(k)) map.set(k, p.department || ''); });
    const list = Array.from(map, ([key, label]) => ({ key, label }));
    if (cast.length) list.push({ key: CAST_DEPARTMENT_KEY, label: t('projectCrew.kind.cast') });
    return list;
  })();
  const myCrewDepartmentNames = departmentOptions
    .filter(o => o.key !== CAST_DEPARTMENT_KEY && myHeadDepartments.includes(o.key)).map(o => o.label);
  const headLabel = (headUid: string) => (departmentHeads[headUid] || [])
    .map(k => departmentOptions.find(o => o.key === k)?.label || k).join(', ');

  // A person's actions: one main button (Invite / Resend) plus the rest in the ⋯ menu.
  const personActions = (person: ProjectPerson, at: string): { primary: React.ReactNode; items: RowMenuItem[] } => {
    const state = person.linkState;
    const isProjectOwner = person.linkedUid === project.owner_uid;
    const isEditor = !!person.linkedUid && editorIds.includes(person.linkedUid);
    const mayEditPerson = canManage || person.createdBy === uid;
    const items: RowMenuItem[] = [];
    let primary: React.ReactNode = null;
    if (state === 'unlinked' || state === 'declined') {
      primary = (
        <button type="button" onClick={() => setMode({ type: 'invite', id: person.id, at })}
          className="px-2.5 py-1 text-xs rounded border border-blue-300 text-blue-700 hover:bg-blue-50 inline-flex items-center gap-1">
          <Mail className="w-3 h-3" aria-hidden="true" />{t(person.matchedUid ? 'projectCrew.actions.sendInvite' : 'projectCrew.actions.invite')}
        </button>
      );
    } else if (state === 'invited') {
      primary = (
        <button type="button" onClick={() => setMode({ type: 'invite', id: person.id, at })}
          className="px-2.5 py-1 text-xs rounded border border-gray-300 text-gray-700 hover:bg-gray-50">{t('projectCrew.actions.resend')}</button>
      );
      items.push({ label: t('projectCrew.actions.withdraw'), onSelect: () => run(() => cancelInvite(project.id, person.id), 'projectCrew.errors.saveFailed') });
    }
    if (state !== 'linked' && mayEditPerson) {
      items.push({
        label: t('projectCrew.actions.confirmedToggle'), checked: !!person.confirmed,
        onSelect: () => {
          if (person.confirmed || window.confirm(t('projectCrew.confirmConfirmed', { name: person.name }))) {
            run(() => setPersonConfirmed(project.id, person.id, !person.confirmed), 'projectCrew.errors.saveFailed');
          }
        }
      });
      items.push({
        label: t(person.invitedUid || person.candidateUid ? 'projectCrew.actions.changeAccount' : 'projectCrew.actions.linkAccount'),
        onSelect: () => setMode({ type: 'invite', id: person.id, at, link: true })
      });
    }
    if (state !== 'linked' && isOwner) {
      items.push({
        label: t('projectCrew.actions.editorOnAccept'), checked: !!person.editorOnAccept,
        onSelect: () => run(() => setEditorOnAccept(project.id, person.id, !person.editorOnAccept), 'projectCrew.errors.saveFailed')
      });
    }
    if (state === 'linked' && isOwner && !isProjectOwner) {
      items.push({
        label: t('projectCrew.actions.editorToggle'), checked: isEditor,
        onSelect: () => run(() => setProjectEditor(project.id, person.linkedUid as string, !isEditor), 'projectCrew.errors.saveFailed', onAccessChanged)
      });
    }
    if (state === 'linked' && canManage && !isProjectOwner && person.linkedUid && !isEditor) {
      items.push({
        label: t('projectCrew.departmentHead.button'), checked: (departmentHeads[person.linkedUid] || []).length > 0,
        onSelect: () => setHeadPickerFor(person.id)
      });
    }
    if (mayEditPerson) {
      items.push({ label: t('projectCrew.actions.editContactShort'), onSelect: () => setMode({ type: 'editPerson', id: person.id, at }) });
    }
    if (state === 'linked' && canManage && (isOwner || !isProjectOwner)) {
      items.push({
        label: t('projectCrew.actions.removeFromCrew'), danger: true,
        onSelect: () => {
          if (window.confirm(t('projectCrew.confirmRemove', { name: person.name }))) {
            // Only removing yourself changes your own access, so only then reload.
            run(() => unlinkPerson(project.id, person.id), 'projectCrew.errors.saveFailed',
              person.linkedUid === uid ? onAccessChanged : undefined);
          }
        }
      });
    }
    return { primary, items };
  };

  // Unassigned people list (owner/editors only).
  const renderPersonActions = (person: ProjectPerson, at: string) => {
    if (!canManage) return null;
    const { primary, items } = personActions(person, at);
    return (
      <div className="flex items-center gap-1.5 justify-end">
        {primary}
        <RowMenu items={items} label={t('projectCrew.actions.more', { name: person.name })} />
      </div>
    );
  };

  const formProps = {
    people, lang, positionsByPerson, ownerUid: uid, ownerName, ownerPhoto,
    onCancel: () => setMode({ type: 'none' })
  };

  const renderPosition = (position: ProjectPosition) => {
    const state = displayStateOf(position);
    const person = position.assigneeId ? peopleById[position.assigneeId] : undefined;
    const name = position.assigneeName || person?.name;
    const profile = position.assigneeUid ? profiles[position.assigneeUid] : undefined;
    const isMe = !!uid && position.assigneeUid === uid;
    const muted = state === 'unlinked' || state === 'invited' || state === 'declined';
    const posMgr = canManagePosition(position);

    if (mode.type === 'editPosition' && mode.id === position.id) {
      return (
        <li key={position.id} className="py-2">
          {position.kind === 'cast' ? (
            <CastForm initial={position} {...formProps} focusWho={mode.assign}
              onSave={(input, who) => savePosition(input, who, position.id)} />
          ) : (
            <PositionForm initial={position} counts={counts} {...formProps} focusWho={mode.assign}
              fixedDepartments={canManage ? undefined : myCrewDepartmentNames}
              onSave={(input, who) => savePosition(input, who, position.id)} />
          )}
          {person && (canManage || person.createdBy === uid) && (
            <button type="button" onClick={() => setMode({ type: 'editPerson', id: person.id, at: position.id })}
              className="mt-2 text-sm text-blue-700 hover:underline">
              {t('projectCrew.actions.editContact', { name: person.name })}
            </button>
          )}
        </li>
      );
    }

    return (
      <li key={position.id} className="py-2.5">
        <div className="flex items-center gap-3">
          <CrewAvatar name={name} state={state} photo={profile?.avatar} confirmed={!!position.assigneeConfirmed} />
          <div className="flex-1 min-w-0">
            {state === 'open' ? (
              <p className="text-sm text-gray-400">{t('projectCrew.state.open')}</p>
            ) : state === 'linked' && position.assigneeUid ? (
              <Link to={`/resume/${position.assigneeUid}`} className="text-sm font-medium text-gray-900 hover:underline">{profile?.name || name}</Link>
            ) : (
              <p className={`text-sm font-medium ${muted ? 'text-gray-500' : 'text-gray-900'}`}>{name}</p>
            )}
            <p className="text-xs text-gray-500 truncate">
              {position.kind === 'cast' ? t('projectCrew.asCharacter', { character: position.title }) : position.title}
              {position.kind === 'cast' && position.department && (
                <span className="ml-2 px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">{position.department}</span>
              )}
            </p>
          </div>
          {position.assigneeUid && (position.assigneeUid === project.owner_uid || editorIds.includes(position.assigneeUid)) && (
            <span className="text-xs px-2 py-0.5 rounded bg-violet-50 text-violet-800">
              {t(position.assigneeUid === project.owner_uid ? 'projectCrew.role.owner' : 'projectCrew.role.editor')}
            </span>
          )}
          {position.assigneeUid && position.assigneeUid !== project.owner_uid && (departmentHeads[position.assigneeUid] || []).length > 0 && (
            <span className="text-xs px-2 py-0.5 rounded bg-teal-50 text-teal-800" title={headLabel(position.assigneeUid)}>
              {t('projectCrew.role.departmentHead', { departments: headLabel(position.assigneeUid) })}
            </span>
          )}
          {person?.editorOnAccept && state !== 'linked' && (
            <span className="text-xs px-2 py-0.5 rounded bg-violet-50 text-violet-800">{t('projectCrew.role.editorOnAccept')}</span>
          )}
          <StatePill state={state} matched={!!person?.matchedUid} member={!!person?.candidateUid} byEmail={!!person?.invitedEmail && !person?.invitedUid}
            confirmed={!!(person?.confirmed ?? position.assigneeConfirmed)} />
          {posMgr && (candidatesByPosition[position.id] || []).length > 0 && (
            <button type="button" onClick={() => setOpenShortlist(openShortlist === position.id ? '' : position.id)}
              aria-expanded={openShortlist === position.id}
              className="px-2 py-0.5 text-xs rounded-full border border-amber-300 bg-amber-50 text-amber-800">
              {t('projectCrew.shortlist.count', { count: (candidatesByPosition[position.id] || []).length })}
            </button>
          )}
          {posMgr && state === 'open' && (
            <button type="button" onClick={() => setMode({ type: 'editPosition', id: position.id, assign: true })}
              className="px-2.5 py-1 text-xs rounded border border-blue-300 text-blue-700 hover:bg-blue-50 inline-flex items-center gap-1">
              <UserPlus className="w-3 h-3" aria-hidden="true" />{t('projectCrew.actions.assign')}
            </button>
          )}
          {posMgr && (() => {
            const actions = person ? personActions(person, position.id) : { primary: null, items: [] as RowMenuItem[] };
            const items: RowMenuItem[] = [
              {
                label: (candidatesByPosition[position.id] || []).length
                  ? t('projectCrew.shortlist.count', { count: (candidatesByPosition[position.id] || []).length })
                  : t('projectCrew.shortlist.open'),
                onSelect: () => setOpenShortlist(openShortlist === position.id ? '' : position.id)
              },
              ...actions.items,
              { label: t('projectCrew.actions.editRole'), onSelect: () => setMode({ type: 'editPosition', id: position.id }) },
              {
                label: t('projectCrew.actions.deleteRole'), danger: true,
                onSelect: () => {
                  if (window.confirm(t('projectCrew.confirmDeletePosition', { title: position.title }))) {
                    run(() => deletePosition(project.id, position.id), 'projectCrew.errors.saveFailed');
                  }
                }
              }
            ];
            return (
              <>
                {actions.primary}
                <RowMenu items={items} label={t('projectCrew.actions.more', { name: name || position.title })} />
              </>
            );
          })()}
          {!canManage && isMe && position.assigneeId && (
            <button type="button" onClick={() => {
              if (window.confirm(t('projectCrew.confirmLeave'))) {
                run(() => unlinkPerson(project.id, position.assigneeId as string), 'projectCrew.errors.saveFailed', onAccessChanged);
              }
            }} className="px-2.5 py-1 text-xs rounded border border-gray-300 text-gray-700 hover:bg-gray-50">{t('projectCrew.actions.leave')}</button>
          )}
        </div>
        {person && headPickerFor === person.id && person.linkedUid && (
          <DepartmentHeadPicker options={departmentOptions} initial={departmentHeads[person.linkedUid] || []}
            onSave={async keys => { await setDepartmentHead(project.id, person.linkedUid as string, keys); onAccessChanged?.(); }}
            onClose={() => setHeadPickerFor('')} />
        )}
        {posMgr && openShortlist === position.id && (
          <ShortlistPanel position={position} candidates={candidatesByPosition[position.id] || []} peopleById={peopleById}
            people={people} positionsByPerson={positionsByPerson} ownerUid={uid} ownerName={ownerName} ownerPhoto={ownerPhoto}
            onAdd={(who, note) => addShortlistOption(position, who, note)}
            onChoose={(candidate, confirm) => chooseShortlistOption(position, candidate, confirm)}
            onRemove={removeShortlistOption}
            onNote={(candidate, note) => run(() => updateCandidateNote(project.id, candidate.id, note), 'projectCrew.errors.saveFailed')} />
        )}
        {person && mode.type === 'invite' && mode.id === person.id && mode.at === position.id && (
          <div className="mt-2">
            <InviteDialog key={`${person.id}-${mode.type === 'invite' && mode.link ? 'link' : 'invite'}`} person={person} ownerUid={uid} onSend={(options, email) => sendInvite(person, options, email)}
              editorChoice={isOwner ? { initial: !!person.editorOnAccept, onSet: v => setEditorOnAccept(project.id, person.id, v) } : undefined}
              linkMode={mode.type === 'invite' && !!mode.link}
              onLinkOnly={accountId => updatePerson(project.id, person.id, {
                name: person.name, email: person.email, phone: person.phone, notes: person.notes, candidateUid: accountId
              })}
              onClose={() => setMode({ type: 'none' })} />
          </div>
        )}
        {person && mode.type === 'editPerson' && mode.id === person.id && mode.at === position.id && (
          <div className="mt-2">
            <PersonForm initial={person} onSave={async input => { await updatePerson(project.id, person.id, input); setMode({ type: 'none' }); }}
              onCancel={() => setMode({ type: 'none' })} />
          </div>
        )}
      </li>
    );
  };

  // Crew and Cast are separate blocks, each with its own add row.
  const renderBlock = (kind: PositionKind, count: number, list: React.ReactNode) => {
    const adding = mode.type === (kind === 'crew' ? 'addCrew' : 'addCast');
    return (
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h4 className="sr-only">{t(`projectCrew.kind.${kind}`)}</h4>
          <span className="text-sm text-gray-500">{count > 0 ? t(kind === 'crew' ? 'projectCrew.crewHint' : 'projectCrew.castHint') : ''}</span>
          {(canManage || (kind === 'crew' ? myCrewDepartmentNames.length > 0 : myHeadDepartments.includes(CAST_DEPARTMENT_KEY))) && !adding && (
            <button type="button" onClick={() => { setNotice(''); setLastAddedId(''); setMode({ type: kind === 'crew' ? 'addCrew' : 'addCast' }); }}
              className="px-3 py-1.5 text-sm rounded border border-blue-300 text-blue-700 hover:bg-blue-50 inline-flex items-center gap-1">
              <Plus className="w-4 h-4" aria-hidden="true" />{t(kind === 'crew' ? 'projectCrew.actions.addCrew' : 'projectCrew.actions.addCast')}
            </button>
          )}
        </div>
        {adding && (
          <div className="mb-4 space-y-3">
            {notice && (
              <div role="status" className="flex flex-wrap items-center gap-3 p-2.5 bg-green-50 border border-green-200 rounded text-sm text-green-800">
                <span className="flex-1">{notice}</span>
                {lastAddedId && (
                  <button type="button" onClick={undoLastAdd} className="font-medium underline">{t('projectCrew.board.undo')}</button>
                )}
              </div>
            )}
            {kind === 'crew' ? (
              <PositionForm counts={counts} {...formProps} fixedDepartments={canManage ? undefined : myCrewDepartmentNames}
                onCancel={closeBoard} onSave={(input, who) => savePosition(input, who)} />
            ) : (
              <CastForm {...formProps} onCancel={closeBoard} onSave={(input, who) => savePosition(input, who)} />
            )}
          </div>
        )}
        {count > 0 ? list : !adding && (
          <p className="text-sm text-gray-500 py-2 text-center">{t(kind === 'crew' ? 'projectCrew.empty.crew' : 'projectCrew.empty.cast')}</p>
        )}
      </div>
    );
  };

  return (
    <section className="bg-white rounded-lg border border-gray-200 p-6" aria-labelledby="crew-cast-heading">
      {!isOwner && <ProjectInviteBanner projectId={project.id} onAccepted={onAccessChanged} />}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-gray-600" aria-hidden="true" />
          <h3 id="crew-cast-heading" className="text-lg font-semibold text-gray-900">{t('projectCrew.title')}</h3>
          {positions.length > 0 && (
            <span className="text-xs text-gray-500">{t('projectCrew.filledCount', { filled, total: positions.length })}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
        <div className="inline-flex rounded-lg border border-gray-300 p-0.5" role="group" aria-label={t('projectCrew.view.modeLabel')}>
          {(['view', 'manage'] as const).map(m => (
            <button key={m} type="button" aria-pressed={viewMode === m} onClick={() => { setViewMode(m); setMode({ type: 'none' }); }}
              className={`px-3 py-1 text-sm rounded-md ${viewMode === m ? 'bg-gray-900 text-white' : 'text-gray-700 hover:bg-gray-100'}`}>
              {t(`projectCrew.view.${m}`)}
            </button>
          ))}
        </div>
        {canManageAny && positions.length > 0 && (
          <button type="button" onClick={() => setContactSheetOpen(true)}
            className="px-3 py-1.5 text-sm rounded border border-gray-300 text-gray-800 hover:bg-gray-50 inline-flex items-center gap-1.5">
            <Contact className="w-4 h-4" aria-hidden="true" />{t('projectCrew.contactSheet.open')}
          </button>
        )}
        </div>
      </div>
      {contactSheetOpen && <ContactSheetDialog projectId={project.id} onClose={() => setContactSheetOpen(false)} />}
      {viewMode === 'view' ? (
        <>
          <p className="text-xs text-gray-500 mb-4">{t('projectCrew.view.previewNote')}</p>
          {loading
            ? <div className="space-y-3" aria-busy="true">{[1, 2, 3].map(i => <div key={i} className="h-12 bg-gray-100 rounded animate-pulse" />)}</div>
            : <CrewDirectory entries={directoryEntries} />}
        </>
      ) : (<>
      {/* Crew and Cast as tabs so cast is never buried under a long crew list. */}
      <div className="flex gap-1 mb-5 border-b border-gray-200" role="tablist" aria-label={t('projectCrew.title')}>
        {(['crew', 'cast'] as PositionKind[]).map(k => {
          const n = k === 'crew' ? crew.length : cast.length;
          return (
            <button key={k} type="button" role="tab" aria-selected={tab === k}
              onClick={() => { setTab(k); setMode({ type: 'none' }); setNotice(''); setLastAddedId(''); }}
              className={`px-4 py-2 -mb-px text-sm border-b-2 ${tab === k ? 'border-blue-600 text-blue-700 font-medium' : 'border-transparent text-gray-600 hover:text-gray-900'}`}>
              {t(`projectCrew.kind.${k}`)}{n > 0 && <span className="ml-1.5 text-xs text-gray-500">{n}</span>}
            </button>
          );
        })}
      </div>

      {error && <div role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>}

      {loading ? (
        <div className="space-y-3" aria-busy="true">{[1, 2, 3].map(i => <div key={i} className="h-12 bg-gray-100 rounded animate-pulse" />)}</div>
      ) : (
        <div className="space-y-8">
          {tab === 'crew' && renderBlock('crew', crew.length, (
            <div className="space-y-5">
              <DepartmentFilter options={sections.map(sec => ({ key: sec.key, label: sec.label, count: sec.items.length }))}
                value={sections.some(sec => sec.key === manageFilter) ? manageFilter : ''} onChange={setManageFilter} />
              {sections.filter(sec => !manageFilter || !sections.some(x => x.key === manageFilter) || sec.key === manageFilter).map(section => (
                <div key={section.key}>
                  <h5 className="text-xs font-medium uppercase tracking-wide text-gray-500 mb-1">{section.label}</h5>
                  <ul className="divide-y divide-gray-100">{section.items.map(renderPosition)}</ul>
                </div>
              ))}
            </div>
          ))}
          {tab === 'cast' && renderBlock('cast', cast.length, (
            <ul className="divide-y divide-gray-100">{cast.map(renderPosition)}</ul>
          ))}
          {canManage && unassignedPeople.length > 0 && (
            <div>
              <h4 className="text-xs font-medium uppercase tracking-wide text-gray-500 mb-1">{t('projectCrew.unassignedPeople')}</h4>
              <ul className="divide-y divide-gray-100">
                {unassignedPeople.map(person => (
                  <li key={person.id} className="py-2.5">
                    <div className="flex items-center gap-3">
                      <CrewAvatar name={person.name} state={person.linkState} />
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium ${person.linkState === 'linked' ? 'text-gray-900' : 'text-gray-500'}`}>{person.name}</p>
                        {person.email && <p className="text-xs text-gray-500 truncate">{person.email}</p>}
                      </div>
                      <StatePill state={person.linkState} matched={!!person.matchedUid} member={!!person.candidateUid} byEmail={!!person.invitedEmail && !person.invitedUid} />
                      {renderPersonActions(person, 'unassigned')}
                      {(person.linkState === 'unlinked' || person.linkState === 'declined') && (
                        <button type="button" onClick={() => {
                          if (window.confirm(t('projectCrew.confirmDeletePerson', { name: person.name }))) {
                            run(() => deletePerson(project.id, person.id), 'projectCrew.errors.saveFailed');
                          }
                        }} aria-label={t('projectCrew.actions.deletePerson', { name: person.name })} className="p-1 text-gray-400 hover:text-red-600">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {mode.type === 'invite' && mode.id === person.id && mode.at === 'unassigned' && (
                      <div className="mt-2">
                        <InviteDialog key={`${person.id}-${mode.type === 'invite' && mode.link ? 'link' : 'invite'}`} person={person} ownerUid={uid} onSend={(options, email) => sendInvite(person, options, email)}
              editorChoice={isOwner ? { initial: !!person.editorOnAccept, onSet: v => setEditorOnAccept(project.id, person.id, v) } : undefined}
              linkMode={mode.type === 'invite' && !!mode.link}
              onLinkOnly={accountId => updatePerson(project.id, person.id, {
                name: person.name, email: person.email, phone: person.phone, notes: person.notes, candidateUid: accountId
              })}
                          onClose={() => setMode({ type: 'none' })} />
                      </div>
                    )}
                    {mode.type === 'editPerson' && mode.id === person.id && mode.at === 'unassigned' && (
                      <div className="mt-2">
                        <PersonForm initial={person} onSave={async input => { await updatePerson(project.id, person.id, input); setMode({ type: 'none' }); }}
                          onCancel={() => setMode({ type: 'none' })} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      </>)}
    </section>
  );
};

export default ProjectCrewCast;
