// Édition manuelle d'un tracé orthogonal (façon draw.io) : déplacer un segment, un coude, ajouter / retirer un coude.
// Les fonctions travaillent sur la liste complète des points (port de départ … port d'arrivée) et renvoient une nouvelle liste.
import type { Point } from '../types';

const EPS = 0.5;
const isH = (a: Point, b: Point) => Math.abs(a.y - b.y) < EPS;

/** Garantit un court segment de sortie / d'arrivée (« talon ») collé à chaque port, qui reste fixe pendant l'édition. */
export function expandStubs(points: Point[], stub: number): Point[] {
  if (points.length < 2) return points.map((p) => ({ ...p }));
  const pts = points.map((p) => ({ ...p }));
  const cut = (a: Point, b: Point): Point | null => {
    const len = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    if (len <= stub * 1.5) return null;
    return isH(a, b) ? { x: a.x + Math.sign(b.x - a.x) * stub, y: a.y } : { x: a.x, y: a.y + Math.sign(b.y - a.y) * stub };
  };
  const s = cut(pts[0], pts[1]);
  if (s) pts.splice(1, 0, s);
  const n = pts.length;
  const e = cut(pts[n - 1], pts[n - 2]);
  if (e) pts.splice(n - 1, 0, e);
  // segment unique (ports face à face) : on garantit au moins deux talons
  if (pts.length === 2) {
    const [a, b] = pts;
    const mx = (a.x + b.x) / 2;
    return [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b];
  }
  return pts;
}

/** Segments déplaçables : tous sauf les talons (premier et dernier). */
export const movableSegments = (pts: Point[]) => {
  const out: number[] = [];
  for (let i = 1; i + 2 < pts.length; i++) out.push(i);
  return out;
};

/** Coudes déplaçables : tous sauf les ports et les extrémités des talons. */
export const movableBends = (pts: Point[]) => {
  const out: number[] = [];
  for (let k = 2; k + 2 < pts.length; k++) out.push(k);
  return out;
};

/** Déplace le segment i (pts[i] → pts[i+1]) perpendiculairement, jusqu'à la coordonnée v. */
export function moveSegment(pts: Point[], i: number, v: number): Point[] {
  const out = pts.map((p) => ({ ...p }));
  const h = isH(pts[i], pts[i + 1]);
  for (const k of [i, i + 1]) {
    if (h) out[k].y = v;
    else out[k].x = v;
  }
  return out;
}

/** Déplace le coude k en p ; les segments voisins suivent pour rester orthogonaux (sauf les talons, raccordés par un coude). */
export function moveBend(pts: Point[], k: number, p: Point): Point[] {
  const out = pts.map((q) => ({ ...q }));
  out[k] = { ...p };
  const last = pts.length - 1;
  if (k - 1 >= 2) {
    if (isH(pts[k - 1], pts[k])) out[k - 1].y = p.y;
    else out[k - 1].x = p.x;
  }
  if (k + 1 <= last - 2) {
    if (isH(pts[k], pts[k + 1])) out[k + 1].y = p.y;
    else out[k + 1].x = p.x;
  }
  return out;
}

/** Ajoute un décrochement au point c du segment i : deux coudes à ±gap, prêts à être tirés. */
export function insertJog(pts: Point[], i: number, c: Point, gap = 18): Point[] {
  const a = pts[i];
  const b = pts[i + 1];
  const h = isH(a, b);
  const lo = h ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
  const hi = h ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
  if (hi - lo < gap * 2 + 4) return pts;
  const at = Math.max(lo + gap + 2, Math.min(hi - gap - 2, h ? c.x : c.y));
  const dir = Math.sign((h ? b.x - a.x : b.y - a.y) || 1);
  const p1 = h ? { x: at - dir * gap, y: a.y } : { x: a.x, y: at - dir * gap };
  const p2 = h ? { x: at + dir * gap, y: a.y } : { x: a.x, y: at + dir * gap };
  return [...pts.slice(0, i + 1), p1, p2, ...pts.slice(i + 1)];
}

/** Retire le coude k (le tracé est ensuite recomplété par des coudes automatiques). */
export function removeBend(pts: Point[], k: number): Point[] {
  if (k <= 1 || k >= pts.length - 2) return pts;
  return [...pts.slice(0, k), ...pts.slice(k + 1)];
}

/** Indice du segment le plus proche d'un point. */
export function nearestSegment(pts: Point[], p: Point): number {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const x = Math.max(Math.min(a.x, b.x), Math.min(Math.max(a.x, b.x), p.x));
    const y = Math.max(Math.min(a.y, b.y), Math.min(Math.max(a.y, b.y), p.y));
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}
