// Contact sheet output: CSV (safe for Excel/Sheets) and a printable HTML page
// (the browser's "Save as PDF" makes the PDF).

export interface ContactSheetRow {
  department: string;
  title: string;
  name: string;
  email: string;
  phone: string;
  status: string; // already translated
}

// Quote every cell and neutralize formula injection (=, +, -, @ at the start).
export function csvCell(value: string): string {
  const v = value ?? '';
  // Phone numbers like "+1 809 555 0101" are only digits and punctuation: leave them as typed.
  const phoneLike = /^[+-]?[\d\s().-]+$/.test(v);
  const safe = !phoneLike && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function contactSheetCsv(header: string[], rows: ContactSheetRow[]): string {
  const lines = [header.map(csvCell).join(',')];
  rows.forEach(r => lines.push([r.department, r.title, r.name, r.email, r.phone, r.status].map(csvCell).join(',')));
  // BOM so Excel opens accents (Peña, Cámara) correctly.
  return '﻿' + lines.join('\r\n');
}

export function escapeHtml(value: string): string {
  return (value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

export function contactSheetHtml(title: string, subtitle: string, header: string[], rows: ContactSheetRow[]): string {
  const head = header.map(h => `<th>${escapeHtml(h)}</th>`).join('');
  const body = rows.map(r => `<tr>${[r.department, r.title, r.name, r.email, r.phone, r.status]
    .map(c => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:24px}
  h1{font-size:18px;margin:0 0 4px} p{font-size:12px;color:#555;margin:0 0 16px}
  table{border-collapse:collapse;width:100%;font-size:11px}
  th,td{border:1px solid #ccc;padding:5px 7px;text-align:left;vertical-align:top}
  th{background:#f3f4f6} tr:nth-child(even) td{background:#fafafa}
  @page{size:landscape;margin:12mm}
</style></head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p>
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
}
