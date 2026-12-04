import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Printer, X } from 'lucide-react';
import { ContactRow, errorMessage, getContactSheet } from '../../services/projectCrewCastService';
import { ContactSheetRow, contactSheetCsv, contactSheetHtml } from '../../utilities/contactSheet';

// Crew/cast contact sheet for the owner, editors (whole project) and department heads
// (their departments). Built on the server (getProjectContactSheet): accepted members'
// own profile contacts are only readable there.

const ContactSheetDialog: React.FC<{ projectId: string; onClose: () => void }> = ({ projectId, onClose }) => {
  const { t } = useTranslation();
  const [state, setState] = useState<{ loading: boolean; error: string; projectName: string; rows: ContactRow[] }>({
    loading: true, error: '', projectName: '', rows: []
  });
  const [includeOpen, setIncludeOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getContactSheet(projectId)
      .then(data => { if (!cancelled) setState({ loading: false, error: '', projectName: data.projectName, rows: data.rows }); })
      .catch(err => { if (!cancelled) setState(s => ({ ...s, loading: false, error: errorMessage(err, t('projectCrew.contactSheet.loadFailed')) })); });
    return () => { cancelled = true; };
  }, [projectId, t]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const header = useMemo(() => [
    t('projectCrew.contactSheet.columns.department'),
    t('projectCrew.contactSheet.columns.role'),
    t('projectCrew.contactSheet.columns.name'),
    t('projectCrew.contactSheet.columns.email'),
    t('projectCrew.contactSheet.columns.phone'),
    t('projectCrew.contactSheet.columns.status')
  ], [t]);

  const rows: ContactSheetRow[] = useMemo(() => state.rows
    .filter(r => includeOpen || r.status !== 'open')
    .map(r => ({
      department: r.kind === 'cast' ? t('projectCrew.kind.cast') + (r.department ? ` · ${r.department}` : '') : r.department,
      title: r.title,
      name: r.name,
      email: r.email,
      phone: r.phone,
      status: t(`projectCrew.contactSheet.status.${r.status}`)
    })), [state.rows, includeOpen, t]);

  const fileBase = (state.projectName || 'project').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'project';

  const downloadCsv = () => {
    const blob = new Blob([contactSheetCsv(header, rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileBase}-${t('projectCrew.contactSheet.fileName')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const print = () => {
    const title = t('projectCrew.contactSheet.printTitle', { project: state.projectName });
    const subtitle = t('projectCrew.contactSheet.printSubtitle', { date: new Date().toLocaleDateString() });
    const win = window.open('', '_blank');
    if (!win) { setState(s => ({ ...s, error: t('projectCrew.contactSheet.popupBlocked') })); return; }
    win.document.open();
    win.document.write(contactSheetHtml(title, subtitle, header, rows));
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true"
      aria-labelledby="contact-sheet-title" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-5 py-3">
          <div>
            <h2 id="contact-sheet-title" className="text-lg font-semibold text-gray-900">{t('projectCrew.contactSheet.title')}</h2>
            <p className="text-xs text-gray-500">{t('projectCrew.contactSheet.privacyNote')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('projectCrew.contactSheet.close')}
            className="rounded p-1 text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>

        <div className="flex flex-wrap items-center gap-3 px-5 py-3">
          <label className="inline-flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={includeOpen} onChange={e => setIncludeOpen(e.target.checked)} />
            {t('projectCrew.contactSheet.includeOpen')}
          </label>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={downloadCsv} disabled={state.loading || rows.length === 0}
              className="inline-flex items-center gap-1 rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-50">
              <Download className="h-4 w-4" aria-hidden="true" />{t('projectCrew.contactSheet.downloadCsv')}
            </button>
            <button type="button" onClick={print} disabled={state.loading || rows.length === 0}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              <Printer className="h-4 w-4" aria-hidden="true" />{t('projectCrew.contactSheet.print')}
            </button>
          </div>
        </div>

        <div className="overflow-auto px-5 pb-5">
          {state.error && <p role="alert" className="mb-3 text-sm text-red-700">{state.error}</p>}
          {state.loading ? (
            <div className="space-y-2" aria-busy="true">{[1, 2, 3, 4].map(i => <div key={i} className="h-8 animate-pulse rounded bg-gray-100" />)}</div>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-500">{t('projectCrew.contactSheet.empty')}</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
                  {header.map(h => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r, i) => (
                  <tr key={`${r.title}-${i}`} className="align-top">
                    <td className="py-2 pr-3 text-gray-600">{r.department}</td>
                    <td className="py-2 pr-3 text-gray-900">{r.title}</td>
                    <td className="py-2 pr-3 font-medium text-gray-900">{r.name}</td>
                    <td className="py-2 pr-3">{r.email ? <a className="text-blue-700 hover:underline" href={`mailto:${r.email}`}>{r.email}</a> : ''}</td>
                    <td className="py-2 pr-3">{r.phone ? <a className="text-blue-700 hover:underline" href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}>{r.phone}</a> : ''}</td>
                    <td className="py-2 pr-3 text-gray-600">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default ContactSheetDialog;
