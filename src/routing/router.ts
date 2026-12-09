// ─────────────────────────────────────────────────────────────
//  Moteur de câblage orthogonal
//  1. grille clairsemée (bords des obstacles + points de sortie)
//  2. A* avec pénalité de virage et de couloir déjà occupé
//  3. séparation des câbles parallèles (nudging)
//  4. ponts / coupures aux croisements, coins arrondis
//  5. placement des étiquettes sans chevauchement
// ─────────────────────────────────────────────────────────────
import type { Point } from '../types';

export type Side = 'left' | 'right' | 'top' | 'bottom';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Anchor extends Point {
  side: Side;
}

export interface RouteRequest {
  id: string;
  start: Anchor;
  end: Anchor;
  label?: string;
  /** Tracé manuel : points intermédiaires imposés (les coudes manquants sont ajoutés) */
  fixed?: Point[];
}

const horiz = (s: Side) => s === 'left' || s === 'right';

/**
 * Tracé orthogonal passant par des points imposés : là où deux points consécutifs ne sont pas alignés,
 * un coude est ajouté (sortie et arrivée dans l'axe du port, puis alternance horizontale / verticale).
 */
export function manualPath(start: Anchor, end: Anchor, fixed: Point[]): Point[] {
  const pts: Point[] = [{ x: start.x, y: start.y }, ...fixed.map((p) => ({ x: p.x, y: p.y })), { x: end.x, y: end.y }];
  const out: Point[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = out[out.length - 1];
    const b = pts[i];
    if (Math.abs(a.x - b.x) > 0.5 && Math.abs(a.y - b.y) > 0.5) {
      let hFirst: boolean;
      if (out.length === 1) hFirst = horiz(start.side);
      else if (i === pts.length - 1) hFirst = !horiz(end.side);
      else {
        const pr = out[out.length - 2];
        hFirst = Math.abs(pr.x - a.x) < 0.5; // segment précédent vertical → on repart à l'horizontale
      }
      out.push(hFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y });
    }
    const l = out[out.length - 1];
    if (Math.abs(l.x - b.x) > 0.01 || Math.abs(l.y - b.y) > 0.01) out.push(b);
  }
  return out;
}

export interface Route {
  id: string;
  points: Point[];
  manual?: boolean;
  d: string;
  label?: { x: number; y: number; w: number; h: number; text: string };
}

export interface RouteOptions {
  margin: number;
  stub: number;
  spacing: number;
  radius: number;
  crossing: 'hop' | 'gap';
  hopRadius: number;
  bendPenalty: number;
}

export const DEFAULT_ROUTE_OPTIONS: RouteOptions = {
  margin: 14,
  stub: 22,
  spacing: 7,
  radius: 6,
  crossing: 'hop',
  hopRadius: 4.5,
  bendPenalty: 36,
};

const DIRS: Point[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];
const sideDir = (s: Side): number => (s === 'right' ? 0 : s === 'left' ? 1 : s === 'bottom' ? 2 : 3);
const opposite = (d: number) => (d === 0 ? 1 : d === 1 ? 0 : d === 2 ? 3 : 2);

function uniqSorted(vals: number[]): number[] {
  const s = vals.map((v) => Math.round(v * 2) / 2).sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of s) if (!out.length || v - out[out.length - 1] > 0.75) out.push(v);
  return out;
}

function bsearch(arr: number[], v: number): number {
  let lo = 0;
  let hi = arr.length - 1;
  let best = 0;
  let bestD = Infinity;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const d = Math.abs(arr[mid] - v);
    if (d < bestD) {
      bestD = d;
      best = mid;
    }
    if (arr[mid] < v) lo = mid + 1;
    else hi = mid - 1;
  }
  return best;
}

class Heap {
  private f: number[] = [];
  private s: number[] = [];
  get size() {
    return this.f.length;
  }
  push(f: number, s: number) {
    this.f.push(f);
    this.s.push(s);
    let i = this.f.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.f[p] <= this.f[i]) break;
      [this.f[p], this.f[i]] = [this.f[i], this.f[p]];
      [this.s[p], this.s[i]] = [this.s[i], this.s[p]];
      i = p;
    }
  }
  pop(): number {
    const top = this.s[0];
    const lf = this.f.pop()!;
    const ls = this.s.pop()!;
    if (this.f.length) {
      this.f[0] = lf;
      this.s[0] = ls;
      let i = 0;
      const n = this.f.length;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < n && this.f[l] < this.f[m]) m = l;
        if (r < n && this.f[r] < this.f[m]) m = r;
        if (m === i) break;
        [this.f[m], this.f[i]] = [this.f[i], this.f[m]];
        [this.s[m], this.s[i]] = [this.s[i], this.s[m]];
        i = m;
      }
    }
    return top;
  }
}

const step = (p: Point, d: number, len: number): Point => ({ x: p.x + DIRS[d].x * len, y: p.y + DIRS[d].y * len });

function simplify(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    if (out.length && Math.abs(out[out.length - 1].x - p.x) < 0.01 && Math.abs(out[out.length - 1].y - p.y) < 0.01) continue;
    out.push({ ...p });
    while (out.length >= 3) {
      const a = out[out.length - 3];
      const b = out[out.length - 2];
      const c = out[out.length - 1];
      const col = (Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - c.x) < 0.01) || (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - c.y) < 0.01);
      if (col) out.splice(out.length - 2, 1);
      else break;
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
export function routeAll(obstacles: Rect[], reqs: RouteRequest[], opt: Partial<RouteOptions> = {}, labelBlockers: Rect[] = []): Route[] {
  const o = { ...DEFAULT_ROUTE_OPTIONS, ...opt };
  if (!reqs.length) return [];
  const m = o.margin;
  const inflated = obstacles.map((r) => ({ l: r.x - m, r: r.x + r.w + m, t: r.y - m, b: r.y + r.h + m }));

  // ── 1. Grille
  const xsBase: number[] = [];
  const ysBase: number[] = [];
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const r of inflated) {
    xsBase.push(r.l, r.r);
    ysBase.push(r.t, r.b);
    minX = Math.min(minX, r.l);
    maxX = Math.max(maxX, r.r);
    minY = Math.min(minY, r.t);
    maxY = Math.max(maxY, r.b);
  }
  const stubs = reqs.map((q) => ({
    s1: step(q.start, sideDir(q.start.side), o.stub),
    e1: step(q.end, sideDir(q.end.side), o.stub),
  }));
  const xsAll = [...xsBase];
  const ysAll = [...ysBase];
  for (const s of stubs) {
    xsAll.push(s.s1.x, s.e1.x);
    ysAll.push(s.s1.y, s.e1.y);
    minX = Math.min(minX, s.s1.x, s.e1.x);
    maxX = Math.max(maxX, s.s1.x, s.e1.x);
    minY = Math.min(minY, s.s1.y, s.e1.y);
    maxY = Math.max(maxY, s.s1.y, s.e1.y);
  }
  xsAll.push(minX - 40, maxX + 40);
  ysAll.push(minY - 40, maxY + 40);
  // couloirs centraux entre obstacles
  const xb = uniqSorted(xsBase);
  for (let i = 0; i + 1 < xb.length; i++) if (xb[i + 1] - xb[i] > 24) xsAll.push((xb[i] + xb[i + 1]) / 2);
  const yb = uniqSorted(ysBase);
  for (let i = 0; i + 1 < yb.length; i++) if (yb[i + 1] - yb[i] > 24) ysAll.push((yb[i] + yb[i + 1]) / 2);

  const xs = uniqSorted(xsAll);
  const ys = uniqSorted(ysAll);
  const nx = xs.length;
  const ny = ys.length;
  const N = nx * ny;
  const idx = (xi: number, yi: number) => xi * ny + yi;

  // arêtes bloquées
  const hBlocked = new Uint8Array(N); // (xi,yi) → (xi+1,yi)
  const vBlocked = new Uint8Array(N); // (xi,yi) → (xi,yi+1)
  for (const r of inflated) {
    const x0 = bsearch(xs, r.l);
    const x1 = bsearch(xs, r.r);
    const y0 = bsearch(ys, r.t);
    const y1 = bsearch(ys, r.b);
    for (let xi = x0; xi <= x1; xi++) {
      for (let yi = y0; yi <= y1; yi++) {
        const x = xs[xi];
        const y = ys[yi];
        if (xi + 1 < nx) {
          const mx = (x + xs[xi + 1]) / 2;
          if (mx > r.l && mx < r.r && y > r.t + 0.1 && y < r.b - 0.1) hBlocked[idx(xi, yi)] = 1;
        }
        if (yi + 1 < ny) {
          const my = (y + ys[yi + 1]) / 2;
          if (my > r.t && my < r.b && x > r.l + 0.1 && x < r.r - 0.1) vBlocked[idx(xi, yi)] = 1;
        }
      }
    }
  }
  const hUse = new Float32Array(N);
  const vUse = new Float32Array(N);

  // ── 2. A* par connexion (les plus courtes d'abord)
  const order = reqs
    .map((q, i) => ({ i, d: Math.abs(q.start.x - q.end.x) + Math.abs(q.start.y - q.end.y) }))
    .sort((a, b) => a.d - b.d)
    .map((e) => e.i);

  const raw: Point[][] = new Array(reqs.length);
  const g = new Float64Array(N * 4);
  const came = new Int32Array(N * 4);

  for (const qi of order) {
    const q = reqs[qi];
    if (q.fixed) {
      raw[qi] = manualPath(q.start, q.end, q.fixed);
      continue;
    }
    const { s1, e1 } = stubs[qi];
    const sx = bsearch(xs, s1.x),
      sy = bsearch(ys, s1.y);
    const ex = bsearch(xs, e1.x),
      ey = bsearch(ys, e1.y);
    const startDir = sideDir(q.start.side);
    const finalDir = opposite(sideDir(q.end.side));
    const sNode = idx(sx, sy);
    const eNode = idx(ex, ey);
    g.fill(Infinity);
    came.fill(-1);
    const heap = new Heap();
    const h = (n: number) => Math.abs(xs[(n / ny) | 0] - xs[ex]) + Math.abs(ys[n % ny] - ys[ey]);
    const st0 = sNode * 4 + startDir;
    g[st0] = 0;
    heap.push(h(sNode), st0);
    let found = -1;
    let iter = 0;
    while (heap.size && iter++ < 400000) {
      const st = heap.pop();
      const node = (st / 4) | 0;
      const dir = st % 4;
      if (node === eNode) {
        found = st;
        break;
      }
      const gx = (node / ny) | 0;
      const gy = node % ny;
      const base = g[st];
      for (let nd = 0; nd < 4; nd++) {
        if (nd === opposite(dir)) continue;
        let nxi = gx,
          nyi = gy,
          blocked = 0,
          use = 0;
        if (nd === 0) {
          if (gx + 1 >= nx) continue;
          blocked = hBlocked[idx(gx, gy)];
          use = hUse[idx(gx, gy)];
          nxi = gx + 1;
        } else if (nd === 1) {
          if (gx - 1 < 0) continue;
          blocked = hBlocked[idx(gx - 1, gy)];
          use = hUse[idx(gx - 1, gy)];
          nxi = gx - 1;
        } else if (nd === 2) {
          if (gy + 1 >= ny) continue;
          blocked = vBlocked[idx(gx, gy)];
          use = vUse[idx(gx, gy)];
          nyi = gy + 1;
        } else {
          if (gy - 1 < 0) continue;
          blocked = vBlocked[idx(gx, gy - 1)];
          use = vUse[idx(gx, gy - 1)];
          nyi = gy - 1;
        }
        if (blocked) continue;
        const nNode = idx(nxi, nyi);
        const len = Math.abs(xs[nxi] - xs[gx]) + Math.abs(ys[nyi] - ys[gy]);
        let cost = base + len * (1 + 0.45 * use) + (nd !== dir ? o.bendPenalty : 0);
        if (nNode === eNode) {
          if (nd === opposite(finalDir)) cost += o.bendPenalty * 3;
          else if (nd !== finalDir) cost += o.bendPenalty;
        }
        const ns = nNode * 4 + nd;
        if (cost < g[ns]) {
          g[ns] = cost;
          came[ns] = st;
          heap.push(cost + h(nNode), ns);
        }
      }
    }

    let pts: Point[];
    if (found >= 0) {
      const chain: number[] = [];
      for (let s = found; s >= 0; s = came[s]) chain.push((s / 4) | 0);
      chain.reverse();
      for (let k = 0; k + 1 < chain.length; k++) {
        const a = chain[k],
          b = chain[k + 1];
        const ax = (a / ny) | 0,
          ay = a % ny,
          bx = (b / ny) | 0,
          by = b % ny;
        if (ay === by) hUse[idx(Math.min(ax, bx), ay)] += 1;
        else vUse[idx(ax, Math.min(ay, by))] += 1;
      }
      pts = [{ x: q.start.x, y: q.start.y }, ...chain.map((n) => ({ x: xs[(n / ny) | 0], y: ys[n % ny] })), { x: q.end.x, y: q.end.y }];
      // aligne exactement sur les points de sortie
      pts[1] = { x: s1.x, y: s1.y };
      pts[pts.length - 2] = { x: e1.x, y: e1.y };
    } else {
      const mx = (s1.x + e1.x) / 2;
      pts = [{ x: q.start.x, y: q.start.y }, s1, { x: mx, y: s1.y }, { x: mx, y: e1.y }, e1, { x: q.end.x, y: q.end.y }];
    }
    raw[qi] = simplify(pts);
  }

  // ── 3. Séparation des câbles parallèles
  const auto = raw.filter((_, i) => !reqs[i].fixed);
  nudge(auto, o.spacing, 'h');
  nudge(auto, o.spacing, 'v');
  // tracés manuels : points conservés tels quels (poignées d'édition)
  const routes = raw.map((p, i) => (reqs[i].fixed ? p : simplify(p)));

  // ── 4. Croisements + tracés
  const segs: { r: number; i: number; a: Point; b: Point; hz: boolean }[] = [];
  routes.forEach((pts, r) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i],
        b = pts[i + 1];
      segs.push({ r, i, a, b, hz: Math.abs(a.y - b.y) < 0.01 });
    }
  });
  const hops = new Map<string, number[]>();
  for (const hs of segs) {
    if (!hs.hz) continue;
    const x0 = Math.min(hs.a.x, hs.b.x),
      x1 = Math.max(hs.a.x, hs.b.x);
    const y = hs.a.y;
    for (const vs of segs) {
      if (vs.hz || vs.r === hs.r) continue;
      const x = vs.a.x;
      const y0 = Math.min(vs.a.y, vs.b.y),
        y1 = Math.max(vs.a.y, vs.b.y);
      if (x > x0 + 2 && x < x1 - 2 && y > y0 + 2 && y < y1 - 2) {
        const k = `${hs.r}:${hs.i}`;
        if (!hops.has(k)) hops.set(k, []);
        hops.get(k)!.push(x);
      }
    }
  }

  const out: Route[] = routes.map((pts, r) => ({
    id: reqs[r].id,
    points: pts,
    manual: !!reqs[r].fixed,
    d: buildPath(reqs[r].fixed ? simplify(pts) : pts, reqs[r].fixed ? hopsOnSimplified(pts, hops, r) : (i) => hops.get(`${r}:${i}`) ?? [], o),
  }));

  // ── 5. Étiquettes
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const blockers = [...obstacles.map((b) => ({ x: b.x - 2, y: b.y - 2, w: b.w + 4, h: b.h + 4 })), ...labelBlockers];
  const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  reqs.forEach((q, r) => {
    if (!q.label) return;
    const w = q.label.length * 5.6 + 12;
    const hgt = 14;
    const pts = routes[r];
    const cand = [] as { a: Point; b: Point; len: number }[];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i],
        b = pts[i + 1];
      cand.push({ a, b, len: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) });
    }
    cand.sort((a, b) => b.len - a.len);
    let best: { x: number; y: number; w: number; h: number } | null = null;
    outer: for (const c of cand) {
      const hz = Math.abs(c.a.y - c.b.y) < 0.01;
      const need = hz ? w + 8 : hgt + 8;
      if (c.len < need) continue;
      for (const t of [0.5, 0.35, 0.65, 0.22, 0.78]) {
        const cx = c.a.x + (c.b.x - c.a.x) * t;
        const cy = c.a.y + (c.b.y - c.a.y) * t;
        const rect = { x: cx - w / 2, y: cy - hgt / 2, w, h: hgt };
        if (placed.some((p) => hit(p, rect)) || blockers.some((b) => hit(b, rect))) continue;
        best = rect;
        break outer;
      }
    }
    if (!best && cand.length) {
      // repli : position qui chevauche le moins (étiquettes de ports, autres badges, blocs)
      const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
        Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      let bestScore = Infinity;
      for (const c of cand) {
        for (let t = 0.1; t <= 0.9001; t += 0.05) {
          const cx = c.a.x + (c.b.x - c.a.x) * t;
          const cy = c.a.y + (c.b.y - c.a.y) * t;
          const rect = { x: cx - w / 2, y: cy - hgt / 2, w, h: hgt };
          let sc = Math.abs(t - 0.5) * 2;
          for (const p of placed) sc += overlap(p, rect) * 3;
          for (const b of blockers) sc += overlap(b, rect);
          if (sc < bestScore) {
            bestScore = sc;
            best = rect;
          }
        }
      }
    }
    if (best) {
      placed.push(best);
      out[r].label = { ...best, text: q.label };
    }
  });

  return out;
}

/** Croisements d'un tracé manuel, ré-indexés sur sa version simplifiée (segments colinéaires fusionnés). */
function hopsOnSimplified(pts: Point[], hops: Map<string, number[]>, r: number) {
  const simple = simplify(pts);
  return (si: number) => {
    const a = simple[si];
    const b = simple[si + 1];
    if (!a || !b || Math.abs(a.y - b.y) > 0.01) return [];
    const lo = Math.min(a.x, b.x);
    const hi = Math.max(a.x, b.x);
    const xs: number[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i];
      const q = pts[i + 1];
      if (Math.abs(p.y - a.y) < 0.01 && Math.abs(q.y - a.y) < 0.01 && Math.min(p.x, q.x) >= lo - 0.01 && Math.max(p.x, q.x) <= hi + 0.01) xs.push(...(hops.get(`${r}:${i}`) ?? []));
    }
    return xs;
  };
}

// ─────────────────────────────────────────────────────────────
interface NSeg {
  r: number;
  i: number; // segment index (points i → i+1)
  c: number; // coordonnée constante
  lo: number;
  hi: number;
  endLo: number; // direction (+1/-1) du segment voisin à l'extrémité basse
  endHi: number;
}

function nudge(routes: Point[][], spacing: number, axis: 'h' | 'v') {
  const segs: NSeg[] = [];
  routes.forEach((pts, r) => {
    for (let i = 1; i + 2 < pts.length; i++) {
      const a = pts[i],
        b = pts[i + 1];
      const hz = Math.abs(a.y - b.y) < 0.01;
      if ((axis === 'h') !== hz) continue;
      const c = hz ? a.y : a.x;
      const along = (p: Point) => (hz ? p.x : p.y);
      const perp = (p: Point) => (hz ? p.y : p.x);
      const prev = pts[i - 1],
        next = pts[i + 2];
      // voisin à l'extrémité a et b
      const da = Math.sign(perp(prev) - c);
      const db = Math.sign(perp(next) - c);
      const loIsA = along(a) <= along(b);
      segs.push({
        r,
        i,
        c,
        lo: Math.min(along(a), along(b)),
        hi: Math.max(along(a), along(b)),
        endLo: loIsA ? da : db,
        endHi: loIsA ? db : da,
      });
    }
  });
  const groups = new Map<number, NSeg[]>();
  for (const s of segs) {
    const k = Math.round(s.c);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(s);
  }
  const covers = (s: NSeg, v: number) => v > s.lo + 0.5 && v < s.hi - 0.5;
  // croisements si a est placé AVANT b (coordonnée plus petite)
  const cross = (a: NSeg, b: NSeg) => {
    let n = 0;
    if (a.endLo > 0 && covers(b, a.lo)) n++;
    if (a.endHi > 0 && covers(b, a.hi)) n++;
    if (b.endLo < 0 && covers(a, b.lo)) n++;
    if (b.endHi < 0 && covers(a, b.hi)) n++;
    return n;
  };
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.lo - b.lo);
    // clusters de segments qui se chevauchent
    const clusters: NSeg[][] = [];
    let cur: NSeg[] = [];
    let curHi = -Infinity;
    for (const s of list) {
      if (cur.length && s.lo < curHi - 1) {
        cur.push(s);
        curHi = Math.max(curHi, s.hi);
      } else {
        if (cur.length) clusters.push(cur);
        cur = [s];
        curHi = s.hi;
      }
    }
    if (cur.length) clusters.push(cur);
    for (const cl of clusters) {
      if (cl.length < 2) continue;
      // tri par insertion avec comparateur de croisements
      const ord: NSeg[] = [];
      for (const s of cl) {
        let pos = ord.length;
        while (pos > 0 && cross(ord[pos - 1], s) > cross(s, ord[pos - 1])) pos--;
        ord.splice(pos, 0, s);
      }
      const k = ord.length;
      ord.forEach((s, j) => {
        const off = (j - (k - 1) / 2) * spacing;
        const pts = routes[s.r];
        if (axis === 'h') {
          pts[s.i] = { x: pts[s.i].x, y: s.c + off };
          pts[s.i + 1] = { x: pts[s.i + 1].x, y: s.c + off };
        } else {
          pts[s.i] = { x: s.c + off, y: pts[s.i].y };
          pts[s.i + 1] = { x: s.c + off, y: pts[s.i + 1].y };
        }
      });
    }
  }
}

function buildPath(pts: Point[], hopsOf: (seg: number) => number[], o: RouteOptions): string {
  if (pts.length < 2) return '';
  const n = pts.length;
  const len = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const rad: number[] = pts.map((_, i) => (i === 0 || i === n - 1 ? 0 : Math.min(o.radius, len(pts[i - 1], pts[i]) / 2, len(pts[i], pts[i + 1]) / 2)));
  const toward = (a: Point, b: Point, d: number): Point => {
    const L = len(a, b) || 1;
    return { x: a.x + ((b.x - a.x) / L) * d, y: a.y + ((b.y - a.y) / L) * d };
  };
  const f = (v: number) => Math.round(v * 10) / 10;
  let d = `M${f(pts[0].x)},${f(pts[0].y)}`;
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1],
      b = pts[i];
    const S = i === 1 ? a : toward(a, b, rad[i - 1]);
    const E = i === n - 1 ? b : toward(b, a, rad[i]);
    const hz = Math.abs(a.y - b.y) < 0.01;
    if (hz) {
      const dir = Math.sign(b.x - a.x) || 1;
      const hr = o.hopRadius;
      const xs = hopsOf(i - 1)
        .filter((x) => (x - S.x) * dir > hr + 1 && (E.x - x) * dir > hr + 1)
        .sort((p, q) => (p - q) * dir);
      let last = -Infinity;
      for (const x of xs) {
        if (Math.abs(x - last) < hr * 2 + 2) continue;
        last = x;
        d += ` L${f(x - dir * hr)},${f(a.y)}`;
        if (o.crossing === 'hop') d += ` A${hr},${hr} 0 0 ${dir > 0 ? 1 : 0} ${f(x + dir * hr)},${f(a.y)}`;
        else d += ` M${f(x + dir * hr)},${f(a.y)}`;
      }
    }
    d += ` L${f(E.x)},${f(E.y)}`;
    if (i < n - 1 && rad[i] > 0.5) {
      const C = toward(b, pts[i + 1], rad[i]);
      d += ` Q${f(b.x)},${f(b.y)} ${f(C.x)},${f(C.y)}`;
    }
  }
  return d;
}

export function boundsOf(rects: Rect[], pad = 0): Rect {
  if (!rects.length) return { x: -400, y: -300, w: 800, h: 600 };
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}
