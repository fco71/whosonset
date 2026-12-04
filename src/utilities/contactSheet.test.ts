import { describe, expect, it } from 'vitest';
import { contactSheetCsv, contactSheetHtml, csvCell } from './contactSheet';

describe('contact sheet output', () => {
  it('quotes cells and neutralizes spreadsheet formulas', () => {
    expect(csvCell('Ana "Anita" Pérez')).toBe('"Ana ""Anita"" Pérez"');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1 809 555 0101')).toBe('"+1 809 555 0101"');
    expect(csvCell('+SUM(A1)')).toBe(`"'+SUM(A1)"`);
  });

  it('builds a CSV with a header row and a BOM for Excel', () => {
    const csv = contactSheetCsv(['Dept', 'Role', 'Name', 'Email', 'Phone', 'Status'], [
      { department: 'Cámara', title: 'DP', name: 'Ana', email: 'a@x.com', phone: '', status: 'On crew' }
    ]);
    expect(csv.startsWith('﻿"Dept"')).toBe(true);
    expect(csv).toContain('"Cámara","DP","Ana","a@x.com","","On crew"');
  });

  it('escapes HTML in the printable sheet', () => {
    const html = contactSheetHtml('Film <b>', 'sub', ['A'], [
      { department: '<script>', title: '', name: '', email: '', phone: '', status: '' }
    ]);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Film &lt;b&gt;');
  });
});
