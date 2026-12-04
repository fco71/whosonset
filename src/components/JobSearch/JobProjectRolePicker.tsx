import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../firebase';
import { useManageableProjects } from '../Collaboration/ProjectAccessFields';

// Optional on the job post: which open role on one of my projects this job fills.
// Then "Hire" on an applicant assigns them to that role and sends the crew invite.

export interface JobProjectRole {
  projectId: string;
  projectName: string;
  positionId: string;
  positionTitle: string;
}

interface OpenRole { id: string; label: string; title: string }

const JobProjectRolePicker: React.FC<{
  uid: string;
  value: JobProjectRole | null;
  onChange: (value: JobProjectRole | null) => void;
}> = ({ uid, value, onChange }) => {
  const { t } = useTranslation();
  const projects = useManageableProjects(uid, true);
  const [roles, setRoles] = useState<OpenRole[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const projectId = value?.projectId || '';

  useEffect(() => {
    if (!projectId) { setRoles([]); return; }
    let cancelled = false;
    setLoadingRoles(true);
    getDocs(collection(db, 'Projects', projectId, 'positions')).then(snap => {
      if (cancelled) return;
      const open = snap.docs
        .map(d => ({ id: d.id, ...(d.data() as { kind?: string; department?: string; title?: string; assigneeId?: string | null; order?: number }) }))
        .filter(p => !p.assigneeId && p.title)
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .map(p => ({
          id: p.id,
          title: p.title as string,
          label: p.kind === 'cast'
            ? `${t('projectCrew.kind.cast')} · ${p.title}`
            : `${p.department ? `${p.department} · ` : ''}${p.title}`
        }));
      setRoles(open);
    }).catch(() => { if (!cancelled) setRoles([]); })
      .finally(() => { if (!cancelled) setLoadingRoles(false); });
    return () => { cancelled = true; };
  }, [projectId, t]);

  if (projects.length === 0) return null;

  return (
    <fieldset className="border border-gray-200 rounded-md p-4">
      <legend className="text-base font-medium text-gray-900 px-2">{t('jobHire.linkTitle')}</legend>
      <p className="text-sm text-gray-500 mb-3">{t('jobHire.linkHint')}</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="job-link-project" className="block text-sm font-medium text-gray-700">{t('jobHire.project')}</label>
          <select id="job-link-project" value={projectId}
            onChange={e => {
              const p = projects.find(x => x.id === e.target.value);
              onChange(p ? { projectId: p.id, projectName: p.name, positionId: '', positionTitle: '' } : null);
            }}
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm">
            <option value="">{t('jobHire.noProject')}</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="job-link-role" className="block text-sm font-medium text-gray-700">{t('jobHire.role')}</label>
          <select id="job-link-role" value={value?.positionId || ''} disabled={!projectId || loadingRoles}
            onChange={e => {
              const r = roles.find(x => x.id === e.target.value);
              if (value) onChange({ ...value, positionId: r?.id || '', positionTitle: r?.title || '' });
            }}
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm disabled:bg-gray-100">
            <option value="">{projectId ? (roles.length ? t('jobHire.pickRole') : t('jobHire.noOpenRoles')) : t('jobHire.pickProjectFirst')}</option>
            {roles.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </div>
      </div>
    </fieldset>
  );
};

export default JobProjectRolePicker;
