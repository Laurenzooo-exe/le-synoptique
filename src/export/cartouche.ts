// Cartouche des exports PDF : modèle par défaut, valeurs et mise en page (en mm).
// La même mise en page sert au PDF (jsPDF) et à l'aperçu de l'éditeur (SVG).
import type { Cartouche, CartoucheBind, CartoucheField, CartoucheImage, CartoucheTemplate, Project, Revision } from '../types';

export const FRAME = 6; // retrait du cadre par rapport au bord de la feuille (mm)

export const BIND_LABEL: Record<CartoucheBind, string> = {
  name: 'Titre du projet',
  client: 'Client',
  location: 'Site / salle',
  author: 'Auteur / technicien',
  company: 'Société',
  version: 'Indice',
  date: 'Date',
  page: 'N° de page',
  sheet: 'Titre de la planche',
  custom: 'Texte libre',
};

export const DEFAULT_CARTOUCHE: Cartouche = {
  layout: 'band',
  height: 24,
  accent: '#0f172a',
  showLegend: true,
  showRevisions: false,
  maxRevisions: 3,
  fields: [
    { id: 'f-name', label: 'PROJET', bind: 'name', width: 58, bold: true },
    { id: 'f-client', label: 'CLIENT', bind: 'client', width: 40 },
    { id: 'f-site', label: 'SITE / SALLE', bind: 'location', width: 34 },
    { id: 'f-author', label: 'AUTEUR / TECHNICIEN', bind: 'author', width: 38 },
    { id: 'f-ind', label: 'INDICE', bind: 'version', width: 15 },
    { id: 'f-date', label: 'DATE', bind: 'date', width: 22 },
    { id: 'f-page', label: 'PAGE', bind: 'page', width: 17 },
  ],
};

/** Cartouche effectif : celui du projet, sinon le modèle par défaut de l'utilisateur, sinon le standard. */
export function cartoucheOf(p: Project, templates: CartoucheTemplate[] = [], defaultId?: string): Cartouche {
  if (p.cartouche) return p.cartouche;
  const t = templates.find((x) => x.id === defaultId);
  return t ? t.cartouche : DEFAULT_CARTOUCHE;
}

export type CartoucheCtx = Record<Exclude<CartoucheBind, 'custom'>, string>;

export function cartoucheCtx(p: Project, page: number, total: number, sheet: string): CartoucheCtx {
  return {
    name: p.name,
    client: p.client,
    location: p.location,
    author: p.author,
    company: p.company ?? '',
    version: p.version,
    date: p.date,
    page: `${page} / ${total}`,
    sheet,
  };
}

export const fieldValue = (f: CartoucheField, ctx: CartoucheCtx) => (f.bind === 'custom' ? f.value ?? '' : ctx[f.bind] ?? '');

export interface MmRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CartoucheLayout {
  box: MmRect;
  /** Hauteur à réserver en bas de la feuille (depuis le cadre) */
  reserve: number;
  legend?: MmRect;
  logos: { rect: MmRect; img: CartoucheImage }[];
  cells: { rect: MmRect; field: CartoucheField }[];
  revisions?: { rect: MmRect; rows: Revision[]; cols: { label: string; key: keyof Revision; w: number }[] };
}

const REV_ROW = 4.2;
const logoWidth = (img: CartoucheImage, h: number) => Math.min(55, Math.max(8, (h - 4) * (img.w / Math.max(1, img.h)))) + 4;

function revisionBlock(c: Cartouche, revs: Revision[], x: number, yBottom: number, w: number): CartoucheLayout['revisions'] | undefined {
  if (!c.showRevisions || !revs.length) return undefined;
  const rows = [...revs].slice(-Math.max(1, c.maxRevisions)).reverse();
  const h = REV_ROW * (rows.length + 1);
  const fixed = 12 + 20 + 32;
  return {
    rect: { x, y: yBottom - h, w, h },
    rows,
    cols: [
      { label: 'IND.', key: 'index', w: 12 },
      { label: 'DATE', key: 'date', w: 20 },
      { label: 'OBJET DE LA MODIFICATION', key: 'description', w: Math.max(30, w - fixed) },
      { label: 'AUTEUR', key: 'author', w: 32 },
    ],
  };
}

/** Mise en page du cartouche sur une feuille W × H (mm). */
export function cartoucheLayout(c: Cartouche, revs: Revision[], W: number, H: number): CartoucheLayout {
  const inner = { x: FRAME, w: W - 2 * FRAME, bottom: H - FRAME };
  if (c.layout === 'block') return blockLayout(c, revs, inner);

  const h = Math.max(14, Math.min(60, c.height));
  const y = inner.bottom - h;
  const box: MmRect = { x: inner.x, y, w: inner.w, h };
  const logos: CartoucheLayout['logos'] = [];
  const lw = c.logo ? logoWidth(c.logo, h) : 0;
  const cw = c.clientLogo ? logoWidth(c.clientLogo, h) : 0;
  const avail = inner.w - lw - cw;
  let total = c.fields.reduce((s, f) => s + Math.max(6, f.width), 0);
  const legendMin = c.showLegend ? 36 : 0;
  const scale = total + legendMin > avail ? (avail - legendMin) / Math.max(1, total) : c.showLegend ? 1 : avail / Math.max(1, total);
  total *= scale;
  const legendW = c.showLegend ? avail - total : 0;
  let x = inner.x;
  if (c.logo) {
    logos.push({ rect: { x, y, w: lw, h }, img: c.logo });
    x += lw;
  }
  const legend = c.showLegend ? { x, y, w: legendW, h } : undefined;
  x += legendW;
  const cells = c.fields.map((f) => {
    const w = Math.max(6, f.width) * scale;
    const r = { rect: { x, y, w, h }, field: f };
    x += w;
    return r;
  });
  if (c.clientLogo) logos.push({ rect: { x, y, w: cw, h }, img: c.clientLogo });
  const rw = Math.min(inner.w, Math.max(130, total + cw));
  const revisions = revisionBlock(c, revs, inner.x + inner.w - rw, y, rw);
  return { box, reserve: h + (revisions?.rect.h ?? 0), legend, logos, cells, revisions };
}

function blockLayout(c: Cartouche, revs: Revision[], inner: { x: number; w: number; bottom: number }): CartoucheLayout {
  const B = Math.min(inner.w, 185);
  const x0 = inner.x + inner.w - B;
  const ROW = 10;
  // cases rangées par lignes de largeur B, chaque ligne étirée à la largeur du bloc
  const rows: CartoucheField[][] = [[]];
  let used = 0;
  for (const f of c.fields) {
    const w = Math.max(6, f.width);
    if (used + w > B && rows[rows.length - 1].length) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push(f);
    used += w;
  }
  const fieldRows = rows.filter((r) => r.length);
  const head = c.logo || c.clientLogo || c.showLegend ? 16 : 0;
  const fieldsH = fieldRows.length * ROW;
  const top = inner.bottom - fieldsH - head;
  const cells: CartoucheLayout['cells'] = [];
  fieldRows.forEach((r, i) => {
    const sum = r.reduce((s, f) => s + Math.max(6, f.width), 0);
    let x = x0;
    for (const f of r) {
      const w = (Math.max(6, f.width) / sum) * B;
      cells.push({ rect: { x, y: top + head + i * ROW, w, h: ROW }, field: f });
      x += w;
    }
  });
  const logos: CartoucheLayout['logos'] = [];
  let lx = x0;
  if (c.logo) {
    const w = logoWidth(c.logo, head);
    logos.push({ rect: { x: lx, y: top, w, h: head }, img: c.logo });
    lx += w;
  }
  let rx = x0 + B;
  if (c.clientLogo) {
    const w = logoWidth(c.clientLogo, head);
    rx -= w;
    logos.push({ rect: { x: rx, y: top, w, h: head }, img: c.clientLogo });
  }
  const legend = c.showLegend && head ? { x: lx, y: top, w: rx - lx, h: head } : undefined;
  const revisions = revisionBlock(c, revs, x0, top, B);
  const boxTop = revisions ? revisions.rect.y : top;
  return { box: { x: x0, y: boxTop, w: B, h: inner.bottom - boxTop }, reserve: inner.bottom - boxTop, legend, logos, cells, revisions };
}

/** Réduit une image (logo) à 600 px max et la renvoie en PNG data-URL. */
export function loadLogo(file: File): Promise<CartoucheImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture impossible'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Image non reconnue (PNG, JPG ou SVG)'));
      img.onload = () => {
        const k = Math.min(1, 600 / Math.max(img.naturalWidth || 600, img.naturalHeight || 600));
        const w = Math.max(1, Math.round((img.naturalWidth || 600) * k));
        const h = Math.max(1, Math.round((img.naturalHeight || 300) * k));
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        cv.getContext('2d')!.drawImage(img, 0, 0, w, h);
        resolve({ src: cv.toDataURL('image/png'), w, h });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
