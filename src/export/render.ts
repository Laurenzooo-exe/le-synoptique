// Rendu hors-écran des vues en SVG / PNG (indépendant du zoom écran)
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DisplayOptions, Project, SignalTypeId, ViewId } from '../types';
import { computeFlowLayout, computePatchLayout } from '../views/geometry';
import { FlowDiagram, PatchDiagram, RackDiagram } from '../views/Diagrams';
import { computeRackLayout } from '../lib/rack';
import { LIGHT, type DiagramTheme } from '../views/theme';

export interface RenderedSvg {
  svg: string;
  width: number;
  height: number;
}

export function renderViewSvg(project: Project, view: ViewId, opts: DisplayOptions, theme: DiagramTheme = LIGHT, hidden: Set<SignalTypeId> = new Set()): RenderedSvg {
  const o = { ...opts, showGrid: false };
  let b;
  let inner;
  if (view === 'patch') {
    const layout = computePatchLayout(project, o, hidden);
    b = layout.bounds;
    inner = createElement(PatchDiagram, { project, theme, opts: o, layout });
  } else if (view === 'flow') {
    const layout = computeFlowLayout(project, o, hidden);
    b = layout.bounds;
    inner = createElement(FlowDiagram, { project, theme, opts: o, layout });
  } else {
    const layout = computeRackLayout(project, o.rackFace);
    b = layout.bounds;
    inner = createElement(RackDiagram, { project, theme, opts: o, layout });
  }
  const body = renderToStaticMarkup(inner);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${Math.ceil(b.w)}" height="${Math.ceil(b.h)}" viewBox="${b.x} ${b.y} ${b.w} ${b.h}">` +
    `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${theme.bg}"/>` +
    body +
    `</svg>`;
  return { svg, width: b.w, height: b.h };
}

export function svgToPng(r: RenderedSvg, scale: number, background = '#ffffff'): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const MAX = 14000;
    const s = Math.min(scale, MAX / r.width, MAX / r.height);
    const w = Math.max(1, Math.round(r.width * s));
    const h = Math.max(1, Math.round(r.height * s));
    const img = new Image();
    const url = URL.createObjectURL(new Blob([r.svg], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve({ dataUrl: canvas.toDataURL('image/png'), width: w, height: h });
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}
