import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../firebase';

// Linking a collaboration workspace to a film project, and choosing who gets access:
// the whole crew, chosen departments, or people picked by hand (the normal invite flow).
// Membership for "crew" and "departments" is kept in sync on the server
// (functions/src/projectWorkspaces.ts).

export type ProjectAccessMode = 'crew' | 'departments' | 'manual';
export const CAST_DEPARTMENT = '__cast';

export interface ProjectAccessValue {
  mode: ProjectAccessMode;
  departments: string[];
}

export interface ManageableProject {
  id: string;
  name: string;
}

// Projects the user owns or edits (only those can be linked to a workspace).
export function useManageableProjects(uid: string | undefined, enabled: boolean): ManageableProject[] {
  const [projects, setProjects] = useState<ManageableProject[]>([]);
  useEffect(() => {
    if (!uid || !enabled) return;
    let cancelled = false;
    Promise.all([
      getDocs(query(collection(db, 'Projects'), where('owner_uid', '==', uid))),
      getDocs(query(collection(db, 'Projects'), where('editorIds', 'array-contains', uid)))
    ]).then(([owned, edited]) => {
      if (cancelled) return;
      const map = new Map<string, ManageableProject>();
      [...owned.docs, ...edited.docs].forEach(d => {
        map.set(d.id, { id: d.id, name: String(d.data().projectName || d.id) });
      });
      setProjects(Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name)));
    }).catch(err => console.error('[useManageableProjects]', err));
    return () => { cancelled = true; };
  }, [uid, enabled]);
  return projects;
}

// Departments in use on a project (from its positions), plus Cast when it has cast.
function useProjectDepartments(projectId: string): { departments: string[]; hasCast: boolean } {
  const [state, setState] = useState<{ departments: string[]; hasCast: boolean }>({ departments: [], hasCast: false });
  useEffect(() => {
    if (!projectId) { setState({ departments: [], hasCast: false }); return; }
    let cancelled = false;
    getDocs(collection(db, 'Projects', projectId, 'positions')).then(snap => {
      if (cancelled) return;
      const departments = new Set<string>();
      let hasCast = false;
      snap.docs.forEach(d => {
        const p = d.data();
        if (p.kind === 'cast') hasCast = true;
        else if (typeof p.department === 'string' && p.department.trim()) departments.add(p.department.trim());
      });
      setState({ departments: Array.from(departments).sort((a, b) => a.localeCompare(b)), hasCast });
    }).catch(() => setState({ departments: [], hasCast: false }));
    return () => { cancelled = true; };
  }, [projectId]);
  return state;
}

const ProjectAccessFields: React.FC<{
  projectId: string;
  value: ProjectAccessValue;
  onChange: (value: ProjectAccessValue) => void;
}> = ({ projectId, value, onChange }) => {
  const { t } = useTranslation();
  const { departments, hasCast } = useProjectDepartments(projectId);
  const options: Array<{ key: string; label: string }> = [
    ...departments.map(d => ({ key: d, label: d })),
    ...(hasCast ? [{ key: CAST_DEPARTMENT, label: t('projectCrew.kind.cast') }] : [])
  ];
  const toggle = (key: string) => {
    const has = value.departments.includes(key);
    onChange({ ...value, departments: has ? value.departments.filter(d => d !== key) : [...value.departments, key] });
  };

  return (
    <div className="form-group">
      <label>{t('collaboration.projectAccess.label')}</label>
      <div role="radiogroup" aria-label={t('collaboration.projectAccess.label')} style={{ display: 'grid', gap: 8 }}>
        {(['crew', 'departments', 'manual'] as ProjectAccessMode[]).map(mode => (
          <label key={mode} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
            <input type="radio" name={`project-access-${projectId}`} checked={value.mode === mode}
              onChange={() => onChange({ ...value, mode })} style={{ marginTop: 4 }} />
            <span>
              <strong style={{ fontWeight: 500 }}>{t(`collaboration.projectAccess.${mode}`)}</strong>
              <span style={{ display: 'block', fontSize: 13, opacity: 0.75 }}>{t(`collaboration.projectAccess.${mode}Hint`)}</span>
            </span>
          </label>
        ))}
      </div>
      {value.mode === 'departments' && (
        <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {options.length === 0 && (
            <span style={{ fontSize: 13, opacity: 0.75 }}>{t('collaboration.projectAccess.noDepartments')}</span>
          )}
          {options.map(option => (
            <label key={option.key} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', padding: '4px 10px', border: '1px solid var(--collab-border, #d1d5db)', borderRadius: 999, cursor: 'pointer' }}>
              <input type="checkbox" checked={value.departments.includes(option.key)} onChange={() => toggle(option.key)} />
              {option.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
};

export default ProjectAccessFields;
