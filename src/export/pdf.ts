// Export PDF « dossier technique » : schémas + nomenclatures + cartouche
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Cartouche, DisplayOptions, Project, RackFace, ViewId } from '../types';
import { cartoucheCtx, cartoucheLayout, fieldValue, FRAME, type CartoucheLayout, type CartoucheCtx } from './cartouche';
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
}

const MARGIN = 10;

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

export async function buildPdf(project: Project, o: PdfOptions, display: DisplayOptions, cartouche: Cartouche): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: o.orientation, unit: 'mm', format: o.format, compress: true });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const cart = cartoucheLayout(cartouche, project.revisions ?? [], W, H);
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
    doc.text(t(`${project.name}${project.client ? ' - ' + project.client : ''}`), W - MARGIN - 2, MARGIN + 6, { align: 'right' });
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, MARGIN + 9, W - MARGIN, MARGIN + 9);
  };
  const area = { x: MARGIN + 2, y: MARGIN + 12, w: W - 2 * MARGIN - 4, h: H - FRAME - cart.reserve - 4 - (MARGIN + 12) };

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
    margin: { left: MARGIN + 2, right: MARGIN + 2, top: MARGIN + 13, bottom: FRAME + cart.reserve + 5 },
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
    drawCartouche(doc, cart, cartouche.accent, cartoucheCtx(project, i, total, pageTitles[i - 1] ?? ''), used.map((s) => sig(s)));
  }
  return doc;
}

function drawFrame(doc: jsPDF, W: number, H: number) {
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.rect(MARGIN - 4, MARGIN - 4, W - 2 * (MARGIN - 4), H - 2 * (MARGIN - 4));
}

function drawCartouche(doc: jsPDF, L: CartoucheLayout, accent: string, ctx: CartoucheCtx, sigs: ReturnType<typeof sig>[]) {
  const [ar, ag, ab] = hexToRgb(/^#[0-9a-f]{6}$/i.test(accent) ? accent : '#0f172a');
  const label = (txt: string, x: number, y: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(100, 116, 139);
    doc.text(t(txt), x, y);
  };
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(ar, ag, ab);
  doc.setLineWidth(0.4);
  doc.rect(L.box.x, L.box.y, L.box.w, L.box.h, 'FD');
  doc.setLineWidth(0.3);
  // logos
  for (const lg of L.logos) {
    const k = Math.min((lg.rect.w - 4) / lg.img.w, (lg.rect.h - 4) / lg.img.h);
    const w = lg.img.w * k;
    const h = lg.img.h * k;
    try {
      doc.addImage(lg.img.src, 'PNG', lg.rect.x + (lg.rect.w - w) / 2, lg.rect.y + (lg.rect.h - h) / 2, w, h, undefined, 'FAST');
    } catch {
      /* image illisible : ignorée */
    }
    doc.line(lg.rect.x, lg.rect.y, lg.rect.x, lg.rect.y + lg.rect.h);
    doc.line(lg.rect.x + lg.rect.w, lg.rect.y, lg.rect.x + lg.rect.w, lg.rect.y + lg.rect.h);
  }
  // légende des signaux
  if (L.legend) {
    const g = L.legend;
    label('LÉGENDE DES SIGNAUX', g.x + 2.5, g.y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    let lx = g.x + 2.5;
    let ly = g.y + 8.5;
    for (const s of sigs) {
      const txt = t(s.label);
      const tw = doc.getTextWidth(txt) + 9;
      if (lx + tw > g.x + g.w - 2) {
        lx = g.x + 2.5;
        ly += 4.2;
        if (ly > g.y + g.h - 1.5) break;
      }
      const [r, gg, b] = hexToRgb(s.color);
      doc.setDrawColor(r, gg, b);
      doc.setLineWidth(0.9);
      doc.line(lx, ly - 1, lx + 5, ly - 1);
      doc.setTextColor(30, 41, 59);
      doc.text(txt, lx + 6.2, ly);
      lx += tw;
    }
    doc.setLineWidth(0.3);
  }
  // cases
  doc.setDrawColor(ar, ag, ab);
  for (const { rect: r, field: f } of L.cells) {
    doc.rect(r.x, r.y, r.w, r.h);
    label(f.label, r.x + 1.6, r.y + 3.4);
    doc.setFont('helvetica', f.bold ? 'bold' : 'normal');
    const size = f.bold ? (r.h >= 18 ? 9.5 : 8.4) : r.h >= 18 ? 8 : 7.4;
    doc.setFontSize(size);
    doc.setTextColor(15, 23, 42);
    const lineH = size * 0.3528 * 1.15;
    const maxLines = Math.max(1, Math.floor((r.h - 4.6) / lineH));
    const lines = doc.splitTextToSize(t(fieldValue(f, ctx) || '-'), Math.max(4, r.w - 3)) as string[];
    doc.text(lines.slice(0, maxLines), r.x + 1.6, r.y + 4.4 + lineH);
  }
  // indices de révision
  if (L.revisions) {
    const R = L.revisions;
    doc.setFillColor(255, 255, 255);
    doc.rect(R.rect.x, R.rect.y, R.rect.w, R.rect.h, 'FD');
    const rowH = R.rect.h / (R.rows.length + 1);
    let cx = R.rect.x;
    for (const col of R.cols) {
      if (cx > R.rect.x) doc.line(cx, R.rect.y, cx, R.rect.y + R.rect.h);
      label(col.label, cx + 1.4, R.rect.y + rowH - 1.2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(15, 23, 42);
      R.rows.forEach((row, i) => {
        const v = (doc.splitTextToSize(t(String(row[col.key] ?? '')), col.w - 2.4) as string[])[0] ?? '';
        doc.text(v, cx + 1.4, R.rect.y + rowH * (i + 2) - 1.2);
      });
      cx += col.w;
    }
    for (let i = 1; i <= R.rows.length; i++) doc.line(R.rect.x, R.rect.y + rowH * i, R.rect.x + R.rect.w, R.rect.y + rowH * i);
  }
}
