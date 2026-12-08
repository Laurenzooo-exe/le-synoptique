// Export PDF « dossier technique » : schémas + nomenclatures + cartouche
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { DisplayOptions, Project, RackFace, ViewId } from '../types';
import { renderViewSvg, svgToPng } from './render';
import { rackItemsOf, rackTotals, racksOf } from '../lib/rack';
import { rackUnits } from '../lib/model';
import { sig, ROLE_LABEL, STATUS_LABEL } from '../data/signals';
import { devMap, effectiveStatus, findPort } from '../lib/model';

export interface PdfOptions {
  format: 'a4' | 'a3';
  orientation: 'landscape' | 'portrait';
  content: 'active' | 'full';
  activeView: ViewId;
  include: { flow: boolean; patch: boolean; racks: boolean; sources: boolean; patchlist: boolean; devices: boolean };
  title: string;
  client: string;
  author: string;
  version: string;
  date: string;
  company: string;
}

const MARGIN = 10;
const CART_H = 24;

// jsPDF (Helvetica WinAnsi) : on remplace les caractères non supportés
const t = (s: string) =>
  (s ?? '')
    .replace(/[→⇄]/g, '->')
    .replace(/[…]/g, '...')
    .replace(/[’]/g, "'")
    .replace(/[Ω]/g, 'Ohm')
    .replace(/[|]/g, '|');

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export async function buildPdf(project: Project, o: PdfOptions, display: DisplayOptions): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: o.orientation, unit: 'mm', format: o.format, compress: true });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const devs = devMap(project);
  const pageTitles: string[] = [];
  let first = true;
  const newPage = (title: string) => {
    if (!first) doc.addPage(o.format, o.orientation);
    first = false;
    pageTitles.push(title);
    drawHeader(title);
  };
  const drawHeader = (title: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(t(title), MARGIN + 2, MARGIN + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(t(`${o.title}${o.client ? ' - ' + o.client : ''}`), W - MARGIN - 2, MARGIN + 6, { align: 'right' });
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, MARGIN + 9, W - MARGIN, MARGIN + 9);
  };
  const area = { x: MARGIN + 2, y: MARGIN + 12, w: W - 2 * MARGIN - 4, h: H - 2 * MARGIN - CART_H - 15 };

  const hasRacks = racksOf(project).length > 0;
  const views: { id: ViewId; title: string; face?: RackFace }[] = [];
  const TITLES: Record<ViewId, string> = { flow: 'Schéma visuel & flux', patch: 'Vue Patch E/S & blocs techniques', rack: 'Élévation des baies' };
  if (o.content === 'active') {
    if (o.activeView === 'rack') {
      views.push({ id: 'rack', title: 'Élévation des baies - face avant', face: 'front' });
      views.push({ id: 'rack', title: 'Élévation des baies - face arrière', face: 'rear' });
    } else views.push({ id: o.activeView, title: TITLES[o.activeView] });
  } else {
    if (o.include.flow) views.push({ id: 'flow', title: TITLES.flow });
    if (o.include.patch) views.push({ id: 'patch', title: TITLES.patch });
    if (o.include.racks && hasRacks) {
      views.push({ id: 'rack', title: 'Élévation des baies - face avant', face: 'front' });
      views.push({ id: 'rack', title: 'Élévation des baies - face arrière', face: 'rear' });
    }
  }

  for (const v of views) {
    newPage(v.title);
    const r = renderViewSvg(project, v.id, v.face ? { ...display, rackFace: v.face } : display);
    // résolution cible ~ 220 dpi sur la zone
    const fit = Math.min(area.w / r.width, area.h / r.height);
    const pxPerMm = 220 / 25.4;
    const scale = Math.max(0.5, Math.min(4, (fit * pxPerMm)));
    const png = await svgToPng(r, scale, '#f6f7f9');
    const iw = r.width * fit;
    const ih = r.height * fit;
    const ix = area.x + (area.w - iw) / 2;
    const iy = area.y + (area.h - ih) / 2;
    doc.setFillColor(246, 247, 249);
    doc.rect(area.x, area.y, area.w, area.h, 'F');
    doc.addImage(png.dataUrl, 'PNG', ix, iy, iw, ih, undefined, 'FAST');
  }

  const tableCommon = {
    margin: { left: MARGIN + 2, right: MARGIN + 2, top: MARGIN + 13, bottom: MARGIN + CART_H + 4 },
    styles: { font: 'helvetica', fontSize: o.format === 'a3' ? 8.5 : 7.4, cellPadding: 1.4, lineColor: [226, 232, 240] as [number, number, number], lineWidth: 0.1, textColor: [30, 41, 59] as [number, number, number] },
    headStyles: { fillColor: [15, 23, 42] as [number, number, number], textColor: 255, fontStyle: 'bold' as const },
    alternateRowStyles: { fillColor: [248, 250, 252] as [number, number, number] },
  };

  const wantTables = o.content === 'full';
  if (wantTables && o.include.sources && project.sources.length) {
    newPage('Nomenclature des sources');
    const rows = [...project.sources]
      .sort((a, b) => a.code.localeCompare(b.code, 'fr', { numeric: true }))
      .map((s) => {
        const d = devs.get(s.deviceId);
        const p = findPort(d, s.portId);
        return [s.code, s.name, d ? `${d.name} (${d.model})` : '-', p ? `${p.label} - ${p.connector}` : '-', sig(s.signalType).label, s.zone, s.status, s.notes].map((x) => t(String(x ?? '')));
      });
    autoTable(doc, {
      ...tableCommon,
      startY: area.y,
      head: [['Code', 'Nom', 'Équipement', 'Port d\'origine', 'Signal', 'Zone', 'Statut', 'Notes']],
      body: rows,
      didDrawPage: () => {
        if (doc.getNumberOfPages() > pageTitles.length) {
          pageTitles.push('Nomenclature des sources (suite)');
        }
      },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 20 } },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 4) {
          const s = project.sources.find((x) => sig(x.signalType).label === data.cell.raw);
          if (s) data.cell.styles.textColor = hexToRgb(sig(s.signalType).color);
        }
      },
    });
  }

  if (wantTables && o.include.patchlist && project.connections.length) {
    newPage('Nomenclature des transmissions & liaisons — Patchlist E/S');
    const sorted = [...project.connections].sort((a, b) => a.ref.localeCompare(b.ref, 'fr', { numeric: true }));
    const rows = sorted.map((c) => {
      const A = devs.get(c.from.deviceId);
      const B = devs.get(c.to.deviceId);
      const pa = findPort(A, c.from.portId);
      const pb = findPort(B, c.to.portId);
      return [
        c.ref,
        A ? A.name : '-',
        pa ? `${pa.label} (${pa.connector})` : c.from.portId,
        B ? B.name : '-',
        pb ? `${pb.label} (${pb.connector})` : c.to.portId,
        c.medium,
        sig(c.signalType).short,
        c.zone,
        STATUS_LABEL[effectiveStatus(c, devs)],
        c.notes,
      ].map((x) => t(String(x ?? '')));
    });
    autoTable(doc, {
      ...tableCommon,
      startY: area.y,
      head: [['Réf.', 'Source', 'Port OUT', 'Destination', 'Port IN', 'Support', 'Signal', 'Zone / Chemin', 'État', 'Notes']],
      body: rows,
      didDrawPage: () => {
        if (doc.getNumberOfPages() > pageTitles.length) pageTitles.push('Patchlist E/S (suite)');
      },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 17 } },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const c = sorted[data.row.index];
        if (data.column.index === 0 || data.column.index === 6) data.cell.styles.textColor = hexToRgb(sig(c.signalType).color);
        if (data.column.index === 8) {
          const st = effectiveStatus(c, devs);
          data.cell.styles.textColor = st === 'alert' ? [220, 38, 38] : st === 'check' ? [217, 119, 6] : [22, 163, 74];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
  }

  if (wantTables && o.include.devices && project.devices.length) {
    newPage('Liste du matériel');
    const rows = [...project.devices]
      .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name))
      .map((d) => {
        const n = project.connections.filter((c) => c.from.deviceId === d.id || c.to.deviceId === d.id).length;
        return [d.name, d.brand, d.model, d.category, ROLE_LABEL[d.role], d.zone, `${n}/${d.ports.length}`, d.notes].map((x) => t(String(x ?? '')));
      });
    autoTable(doc, {
      ...tableCommon,
      startY: area.y,
      head: [['Instance', 'Marque', 'Modèle', 'Catégorie', 'Rôle', 'Zone', 'Ports utilisés', 'Notes']],
      body: rows,
      didDrawPage: () => {
        if (doc.getNumberOfPages() > pageTitles.length) pageTitles.push('Liste du matériel (suite)');
      },
    });
  }

  // ── Bilan des baies (U, puissance, dissipation, poids)
  const wantRackTable = hasRacks && (o.content === 'active' ? o.activeView === 'rack' : o.include.racks);
  if (wantRackTable) {
    newPage('Bilan des baies');
    const totals = racksOf(project).map((r) => rackTotals(project, r));
    autoTable(doc, {
      ...tableCommon,
      startY: area.y,
      head: [['Baie', 'Zone', 'Hauteur', 'Occupés', 'Libres', 'Équipements', 'Accessoires', 'Puissance (W)', 'Dissipation (BTU/h)', 'Poids (kg)']],
      body: totals.map((x) =>
        [x.rack.name, x.rack.zone, `${x.rack.units}U`, `${x.usedU}U`, `${x.freeU}U`, x.devices, x.items, `${x.estimated ? '~ ' : ''}${x.powerW}`, x.btu, `${x.estimated ? '~ ' : ''}${x.weightKg}`].map((c) => t(String(c ?? ''))),
      ),
      didDrawPage: () => {
        if (doc.getNumberOfPages() > pageTitles.length) pageTitles.push('Bilan des baies (suite)');
      },
    });
    const rows: string[][] = [];
    for (const r of racksOf(project)) {
      const entries: { u: number; units: number; label: string; kind: string; face: string }[] = [];
      for (const d of project.devices) if (d.rack?.rackId === r.id && rackUnits(d)) entries.push({ u: d.rack.u, units: rackUnits(d), label: `${d.name} (${d.brand} ${d.model})`, kind: 'Équipement', face: 'Avant + arrière' });
      for (const i of rackItemsOf(project)) if (i.rackId === r.id) entries.push({ u: i.u, units: i.units, label: i.label, kind: 'Accessoire', face: i.face === 'front' ? 'Avant' : 'Arrière' });
      entries.sort((a, b) => b.u - a.u);
      for (const e of entries) rows.push([r.name, e.units > 1 ? `U${e.u}-${e.u + e.units - 1}` : `U${e.u}`, `${e.units}U`, e.label, e.kind, e.face].map((c) => t(c)));
    }
    if (rows.length)
      autoTable(doc, {
        ...tableCommon,
        head: [['Baie', 'Position', 'Hauteur', 'Élément', 'Type', 'Face']],
        body: rows,
        didDrawPage: () => {
          if (doc.getNumberOfPages() > pageTitles.length) pageTitles.push('Bilan des baies (suite)');
        },
      });
  }

  // ── Cartouche sur chaque page
  const used = [...new Set(project.connections.map((c) => c.signalType))];
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    if (pageTitles[i - 1]?.endsWith('(suite)')) drawHeader(pageTitles[i - 1]);
    drawFrame(doc, W, H);
    drawCartouche(doc, W, H, o, i, total, used.map((s) => sig(s)));
  }
  return doc;
}

function drawFrame(doc: jsPDF, W: number, H: number) {
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.rect(MARGIN - 4, MARGIN - 4, W - 2 * (MARGIN - 4), H - 2 * (MARGIN - 4));
}

function drawCartouche(doc: jsPDF, W: number, H: number, o: PdfOptions, page: number, total: number, sigs: ReturnType<typeof sig>[]) {
  const x0 = MARGIN - 4;
  const y0 = H - MARGIN + 4 - CART_H;
  const w = W - 2 * (MARGIN - 4);
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.rect(x0, y0, w, CART_H, 'FD');
  // colonnes : légende (gauche, flexible) | projet | client | auteur | version | date | page
  const cols = [
    { label: 'PROJET', value: o.title, w: 58 },
    { label: 'CLIENT / LIEU', value: o.client, w: 46 },
    { label: 'AUTEUR / TECHNICIEN', value: o.author + (o.company ? ` - ${o.company}` : ''), w: 40 },
    { label: 'INDICE', value: o.version, w: 15 },
    { label: 'DATE', value: o.date, w: 22 },
    { label: 'PAGE', value: `${page} / ${total}`, w: 17 },
  ];
  const fixed = cols.reduce((s, c) => s + c.w, 0);
  const legendW = Math.max(40, w - fixed);
  // légende
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(100, 116, 139);
  doc.text('LÉGENDE DES SIGNAUX', x0 + 2.5, y0 + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  let lx = x0 + 2.5;
  let ly = y0 + 8.5;
  for (const s of sigs) {
    const label = t(s.label);
    const tw = doc.getTextWidth(label) + 9;
    if (lx + tw > x0 + legendW - 2) {
      lx = x0 + 2.5;
      ly += 4.2;
      if (ly > y0 + CART_H - 1.5) break;
    }
    const [r, g, b] = hexToRgb(s.color);
    doc.setDrawColor(r, g, b);
    doc.setLineWidth(0.9);
    doc.line(lx, ly - 1, lx + 5, ly - 1);
    doc.setTextColor(30, 41, 59);
    doc.text(label, lx + 6.2, ly);
    lx += tw;
  }
  // cellules
  let cx = x0 + legendW;
  doc.setLineWidth(0.3);
  doc.setDrawColor(15, 23, 42);
  for (const c of cols) {
    doc.line(cx, y0, cx, y0 + CART_H);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, cx + 2, y0 + 4);
    doc.setFont('helvetica', c.label === 'PROJET' ? 'bold' : 'normal');
    doc.setFontSize(c.label === 'PROJET' ? 9.5 : 8);
    doc.setTextColor(15, 23, 42);
    const lines = doc.splitTextToSize(t(c.value || '-'), c.w - 4) as string[];
    doc.text(lines.slice(0, 3), cx + 2, y0 + 10);
    cx += c.w;
  }
}
