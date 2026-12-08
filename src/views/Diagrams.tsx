// Rendu SVG pur des deux vues — utilisé à l'écran (avec gestionnaires) et à l'export (statique)
import type React from 'react';
import type { Annotation, Connection, DisplayOptions, Project, Selection, SignalTypeId } from '../types';
import type { Route } from '../routing/router';
import type { DiagramTheme } from './theme';
import { CARD_HEADER, CARD_FOOTER, type FlowLayout, type PatchLayout } from './geometry';
import { DeviceIcon } from './icons';
import { RAIL, UNIT_H, type RackItemGeom, type RackLayout } from '../lib/rack';
import type { RackItem } from '../types';
import { sig } from '../data/signals';
import { devMap, effectiveStatus } from '../lib/model';

export type HoverTarget = { kind: 'conn' | 'device'; id: string } | null;

export interface Handlers {
  devDown?: (e: React.PointerEvent, id: string) => void;
  portDown?: (e: React.PointerEvent, deviceId: string, portId: string) => void;
  connDown?: (e: React.PointerEvent, id: string) => void;
  annDown?: (e: React.PointerEvent, id: string, mode: 'move' | 'resize') => void;
  devDouble?: (id: string) => void;
  itemDown?: (e: React.PointerEvent, id: string) => void;
  hover?: (t: HoverTarget) => void;
}

export interface DiagramProps {
  project: Project;
  theme: DiagramTheme;
  opts: DisplayOptions;
  highlight?: { conns: Set<string>; devices: Set<string> } | null;
  selection?: Selection;
  emphasizeSignal?: SignalTypeId | null;
  h?: Handlers;
}

const FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Helvetica, Arial, sans-serif';

/** Titre de colonne : ENTRÉES / SORTIES, en signalant les ports bidirectionnels (E/S). */
function colTitle(ports: { port: { direction: string } }[], main: string): string {
  const nMain = ports.filter((g) => g.port.direction !== 'bidir').length;
  const nBi = ports.length - nMain;
  if (!ports.length) return `${main} (0)`;
  if (!nBi) return `${main} (${nMain})`;
  if (!nMain) return `E/S BIDIR. (${nBi})`;
  return `${main} ${nMain} · E/S ${nBi}`;
}

const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function dimFns(p: DiagramProps) {
  const connDim = (c: Connection) => {
    if (p.emphasizeSignal) return c.signalType !== p.emphasizeSignal;
    if (p.highlight) return !p.highlight.conns.has(c.id);
    return false;
  };
  const devDim = (id: string) => {
    if (p.emphasizeSignal) {
      return !p.project.connections.some((c) => c.signalType === p.emphasizeSignal && (c.from.deviceId === id || c.to.deviceId === id));
    }
    if (p.highlight) return !p.highlight.devices.has(id);
    return false;
  };
  return { connDim, devDim };
}

// ───────────── Zones & notes
function Annotations({ items, theme, h, selection, layer }: { items: Annotation[]; theme: DiagramTheme; h?: Handlers; selection?: Selection; layer: 'zone' | 'note' }) {
  return (
    <g>
      {items
        .filter((a) => a.kind === layer)
        .map((a) => {
          const sel = selection?.kind === 'annotation' && selection.id === a.id;
          if (a.kind === 'zone') {
            return (
              <g key={a.id} data-ann={a.id}>
                <rect x={a.x} y={a.y} width={a.w} height={a.h} rx={14} fill={a.color} fillOpacity={theme.dark ? 0.1 : 0.06} stroke={a.color} strokeOpacity={sel ? 1 : 0.55} strokeWidth={sel ? 2 : 1.4} strokeDasharray="7 5" />
                <g style={{ cursor: h ? 'move' : undefined }} onPointerDown={h?.annDown ? (e) => h.annDown!(e, a.id, 'move') : undefined}>
                  <rect x={a.x + 12} y={a.y - 11} width={a.text.length * 7 + 22} height={22} rx={11} fill={a.color} />
                  <text x={a.x + 23} y={a.y + 4} fontSize={11.5} fontWeight={700} fill="#fff" fontFamily={FONT} letterSpacing={0.4}>
                    {a.text.toUpperCase()}
                  </text>
                </g>
                {h?.annDown && (
                  <path
                    d={`M${a.x + a.w - 14},${a.y + a.h - 4} L${a.x + a.w - 4},${a.y + a.h - 14} M${a.x + a.w - 9},${a.y + a.h - 4} L${a.x + a.w - 4},${a.y + a.h - 9}`}
                    stroke={a.color}
                    strokeWidth={10}
                    strokeOpacity={0.001}
                    style={{ cursor: 'nwse-resize' }}
                    onPointerDown={(e) => h.annDown!(e, a.id, 'resize')}
                  />
                )}
                {h?.annDown && (
                  <path d={`M${a.x + a.w - 14},${a.y + a.h - 4} L${a.x + a.w - 4},${a.y + a.h - 14} M${a.x + a.w - 9},${a.y + a.h - 4} L${a.x + a.w - 4},${a.y + a.h - 9}`} stroke={a.color} strokeWidth={1.6} pointerEvents="none" />
                )}
              </g>
            );
          }
          const lines = a.text.split('\n');
          return (
            <g key={a.id} data-ann={a.id} style={{ cursor: h ? 'move' : undefined }} onPointerDown={h?.annDown ? (e) => h.annDown!(e, a.id, 'move') : undefined}>
              <rect x={a.x} y={a.y} width={a.w} height={a.h} rx={6} fill={theme.noteFill} stroke={sel ? theme.accent : a.color} strokeWidth={sel ? 2 : 1} />
              {lines.map((l, i) => (
                <text key={i} x={a.x + 10} y={a.y + 18 + i * 15} fontSize={11.5} fill={theme.noteText} fontFamily={FONT}>
                  {l}
                </text>
              ))}
              {h?.annDown && <rect x={a.x + a.w - 12} y={a.y + a.h - 12} width={12} height={12} fill="transparent" style={{ cursor: 'nwse-resize' }} onPointerDown={(e) => h.annDown!(e, a.id, 'resize')} />}
            </g>
          );
        })}
    </g>
  );
}

// ───────────── Câbles
function Wires({ p, routes, arrows, endDots }: { p: DiagramProps; routes: Route[]; arrows: boolean; endDots: boolean }) {
  const conns = new Map(p.project.connections.map((c) => [c.id, c]));
  const devs = devMap(p.project);
  const { connDim } = dimFns(p);
  const h = p.h;
  const anyFocus = !!(p.highlight || p.emphasizeSignal);
  return (
    <g fill="none">
      {routes.map((r) => {
        const c = conns.get(r.id);
        if (!c) return null;
        const col = sig(c.signalType).color;
        const dim = connDim(c);
        const sel = p.selection?.kind === 'conn' && p.selection.id === c.id;
        const st = effectiveStatus(c, devs);
        const focused = anyFocus && !dim;
        const start = r.points[0];
        const end = r.points[r.points.length - 1];
        return (
          <g key={r.id} opacity={dim ? 0.13 : 1}>
            <path d={r.d} stroke={p.theme.bg} strokeWidth={5} strokeLinejoin="round" />
            <path
              d={r.d}
              stroke={col}
              strokeWidth={sel ? 3.4 : focused ? 2.8 : 1.9}
              strokeDasharray={st === 'alert' ? '6 4' : st === 'check' ? '2 3' : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
              markerEnd={arrows ? `url(#arrow-${c.signalType})` : undefined}
            />
            {endDots && (
              <>
                <circle cx={start.x} cy={start.y} r={3.6} fill={col} stroke={p.theme.card} strokeWidth={1.2} />
                <circle cx={end.x} cy={end.y} r={3.6} fill={col} stroke={p.theme.card} strokeWidth={1.2} />
              </>
            )}
            {h && (
              <path
                d={r.d}
                stroke="transparent"
                strokeWidth={11}
                style={{ cursor: 'pointer' }}
                data-conn={c.id}
                onPointerDown={(e) => h.connDown?.(e, c.id)}
                onPointerEnter={() => h.hover?.({ kind: 'conn', id: c.id })}
                onPointerLeave={() => h.hover?.(null)}
              />
            )}
          </g>
        );
      })}
    </g>
  );
}

function Labels({ p, routes }: { p: DiagramProps; routes: Route[] }) {
  if (!p.opts.showLabels) return null;
  const conns = new Map(p.project.connections.map((c) => [c.id, c]));
  const devs = devMap(p.project);
  const { connDim } = dimFns(p);
  return (
    <g>
      {routes.map((r) => {
        const c = conns.get(r.id);
        if (!c || !r.label) return null;
        const st = effectiveStatus(c, devs);
        const l = r.label;
        return (
          <g
            key={r.id}
            opacity={connDim(c) ? 0.15 : 1}
            style={{ cursor: p.h ? 'pointer' : undefined }}
            onPointerDown={p.h?.connDown ? (e) => p.h!.connDown!(e, c.id) : undefined}
            onPointerEnter={p.h?.hover ? () => p.h!.hover!({ kind: 'conn', id: c.id }) : undefined}
            onPointerLeave={p.h?.hover ? () => p.h!.hover!(null) : undefined}
          >
            <rect
              x={l.x}
              y={l.y}
              width={l.w}
              height={l.h}
              rx={3.5}
              fill={sig(c.signalType).color}
              stroke={st === 'alert' ? '#ef4444' : st === 'check' ? '#f59e0b' : p.theme.card}
              strokeWidth={st === 'ok' ? 1 : 1.8}
            />
            <text x={l.x + l.w / 2} y={l.y + l.h / 2 + 3.3} textAnchor="middle" fontSize={9.2} fontWeight={700} fill={p.theme.labelText} fontFamily={FONT} letterSpacing={0.3}>
              {l.text}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function ArrowDefs() {
  const ids = new Set<SignalTypeId>();
  return (
    <defs>
      {['sdi', 'hdmi', 'dp', 'hdbaset', 'fiber', 'ref', 'ndi', 'dante', 'qlan', 'ethernet', 'analog', 'aes', 'madi', 'rf', 'speaker', 'confbus', 'intercom', 'serial', 'gpio', 'usb', 'power'].map((id) => {
        if (ids.has(id as SignalTypeId)) return null;
        return (
          <marker key={id} id={`arrow-${id}`} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse" markerUnits="userSpaceOnUse">
            <path d="M0,0.5 L10,5 L0,9.5 L2.5,5 Z" fill={sig(id).color} />
          </marker>
        );
      })}
    </defs>
  );
}

// ───────────── Vue Patch E/S & Blocs techniques
export function PatchDiagram(props: DiagramProps & { layout: PatchLayout }) {
  const { project, theme, layout, h, selection } = props;
  const { devDim } = dimFns(props);
  const anns = project.annotations.filter((a) => a.view === 'patch');
  return (
    <g fontFamily={FONT}>
      <Annotations items={anns} theme={theme} h={h} selection={selection} layer="zone" />
      <Wires p={props} routes={layout.routes} arrows={false} endDots />
      {[...layout.cards.values()].map((c) => {
        const d = c.device;
        const sel = selection?.kind === 'device' && selection.id === d.id;
        const roleCol = theme.role[d.role];
        const ratio = c.total ? c.connected / c.total : 0;
        return (
          <g
            key={d.id}
            transform={`translate(${c.x},${c.y})`}
            opacity={devDim(d.id) ? 0.35 : 1}
            data-device={d.id}
            onPointerEnter={h?.hover ? () => h.hover!({ kind: 'device', id: d.id }) : undefined}
            onPointerLeave={h?.hover ? () => h.hover!(null) : undefined}
            onDoubleClick={h?.devDouble ? () => h.devDouble!(d.id) : undefined}
          >
            <rect x={1.5} y={3} width={c.w} height={c.h} rx={11} fill={theme.dark ? '#000' : '#0f172a'} opacity={theme.dark ? 0.35 : 0.05} />
            <rect
              width={c.w}
              height={c.h}
              rx={11}
              fill={theme.card}
              stroke={sel ? theme.accent : theme.cardBorder}
              strokeWidth={sel ? 2.2 : 1}
              style={{ cursor: h ? 'grab' : undefined }}
              onPointerDown={h?.devDown ? (e) => h.devDown!(e, d.id) : undefined}
            />
            <g pointerEvents="none">
              <path d={`M0,11 A11,11 0 0 1 11,0 H${c.w - 11} A11,11 0 0 1 ${c.w},11 V14 H0 Z`} fill={roleCol} opacity={0.9} />
              <text x={14} y={34} fontSize={13.5} fontWeight={700} fill={theme.text}>
                {trunc(d.name, 30)}
              </text>
              <text x={14} y={50} fontSize={10.5} fill={theme.muted}>
                {trunc(`${d.brand} · ${d.category}`, 40)}
              </text>
              <text x={14} y={63} fontSize={8.6} fontWeight={600} fill={theme.faint} letterSpacing={0.6}>
                {`CONNEXIONS (${c.connected} CONNECTÉES/${c.total})`}
              </text>
              <rect x={c.w - 54} y={57} width={40} height={4} rx={2} fill={theme.divider} />
              <rect x={c.w - 54} y={57} width={40 * ratio} height={4} rx={2} fill={roleCol} />
              <line x1={0} x2={c.w} y1={70} y2={70} stroke={theme.divider} />
              <rect x={0} y={70.5} width={c.w} height={CARD_HEADER - 71} fill={theme.dark ? '#0f1621' : '#f8fafc'} />
              <line x1={0} x2={c.w} y1={CARD_HEADER - 0.5} y2={CARD_HEADER - 0.5} stroke={theme.divider} />
              {/* en-têtes de colonnes ENTRÉES / SORTIES */}
              <path d={`M10,81 H19 M15.5,77.5 L19,81 L15.5,84.5`} stroke={theme.muted} strokeWidth={1.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              <text x={24} y={84.5} fontSize={9} fontWeight={700} fill={theme.muted} letterSpacing={0.8}>
                {colTitle(c.ports.filter((g) => g.side === 'left'), 'ENTRÉES')}
              </text>
              <text x={c.w - 24} y={84.5} fontSize={9} fontWeight={700} fill={theme.muted} letterSpacing={0.8} textAnchor="end">
                {colTitle(c.ports.filter((g) => g.side === 'right'), 'SORTIES')}
              </text>
              <path d={`M${c.w - 19},81 H${c.w - 10} M${c.w - 13.5},77.5 L${c.w - 10},81 L${c.w - 13.5},84.5`} stroke={theme.muted} strokeWidth={1.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              {c.ports.length > 0 && <line x1={c.w / 2} x2={c.w / 2} y1={CARD_HEADER + 4} y2={c.h - CARD_FOOTER - 4} stroke={theme.divider} strokeDasharray="3 3" />}
            </g>
            {c.ports.map((pg) => {
              const px = pg.x - c.x;
              const py = pg.y - c.y;
              const col = sig(pg.port.signalType).color;
              const left = pg.side === 'left';
              const conn = !!pg.connId;
              const dir = pg.port.direction;
              const tag = dir === 'in' ? 'IN' : dir === 'out' ? 'OUT' : 'E/S';
              const tagW = tag === 'IN' ? 15 : tag === 'OUT' ? 22 : 20;
              const tagCol = dir === 'in' ? '#0284c7' : dir === 'out' ? '#ea580c' : '#64748b';
              const tx = left ? 11 : c.w - 11 - tagW;
              const lx = left ? 11 + tagW + 4 : c.w - 11 - tagW - 4;
              // flèche dans la pastille : vers l'intérieur pour une entrée, vers l'extérieur pour une sortie
              const pointsRight = (dir === 'in' && left) || (dir === 'out' && !left);
              const arrow = dir === 'bidir' ? 'M-2.4,0 H2.4' : pointsRight ? 'M-1.4,-2.4 L1.4,0 L-1.4,2.4' : 'M1.4,-2.4 L-1.4,0 L1.4,2.4';
              return (
                <g key={pg.port.id}>
                  <g pointerEvents="none">
                    <rect x={tx} y={py - 9.5} width={tagW} height={11} rx={3} fill={tagCol} opacity={conn ? 1 : 0.14} />
                    <text x={tx + tagW / 2} y={py - 1.5} fontSize={7.4} fontWeight={800} fill={conn ? '#fff' : tagCol} textAnchor="middle" letterSpacing={0.3}>
                      {tag}
                    </text>
                  </g>
                  <text x={lx} y={py - 1} fontSize={10.5} fontWeight={conn ? 600 : 500} fill={conn ? theme.text : theme.muted} textAnchor={left ? 'start' : 'end'} pointerEvents="none">
                    {trunc(pg.port.label, 16)}
                  </text>
                  <text x={left ? 11 : c.w - 11} y={py + 9.5} fontSize={8.4} fill={theme.faint} textAnchor={left ? 'start' : 'end'} pointerEvents="none">
                    {trunc(`${pg.port.connector} · ${sig(pg.port.signalType).short}`, 26)}
                  </text>
                  <circle
                    cx={px}
                    cy={py}
                    r={5.2}
                    fill={conn ? col : theme.portFree}
                    stroke={col}
                    strokeWidth={1.8}
                    data-port={`${d.id}|${pg.port.id}`}
                    style={{ cursor: h ? 'crosshair' : undefined }}
                    onPointerDown={h?.portDown ? (e) => h.portDown!(e, d.id, pg.port.id) : undefined}
                  >
                    <title>{`${pg.port.label} — ${pg.port.connector} (${sig(pg.port.signalType).label}, ${pg.port.direction === 'in' ? 'entrée' : pg.port.direction === 'out' ? 'sortie' : 'bidirectionnel'})${pg.port.notes ? ' — ' + pg.port.notes : ''}`}</title>
                  </circle>
                  <path d={arrow} transform={`translate(${px},${py})`} stroke={conn ? '#fff' : col} strokeWidth={1.4} fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
                </g>
              );
            })}
            {c.ports.length === 0 && (
              <text x={c.w / 2} y={CARD_HEADER + 16} fontSize={10} fill={theme.faint} textAnchor="middle" pointerEvents="none">
                Aucun port connecté
              </text>
            )}
            <g pointerEvents="none">
              <line x1={0} x2={c.w} y1={c.h - CARD_FOOTER} y2={c.h - CARD_FOOTER} stroke={theme.divider} />
              <path transform={`translate(12,${c.h - 20}) scale(0.55)`} d="M10 0 C4.5 0 0 4.3 0 9.6 C0 16.8 10 24 10 24 C10 24 20 16.8 20 9.6 C20 4.3 15.5 0 10 0 Z M10 13 A3.5 3.5 0 1 1 10 6 A3.5 3.5 0 0 1 10 13 Z" fill={theme.faint} />
              <text x={26} y={c.h - 10} fontSize={9.6} fill={theme.muted}>
                {trunc(d.zone || '—', 22)}
              </text>
              <text x={c.w - 12} y={c.h - 10} fontSize={9.6} fill={theme.faint} textAnchor="end" fontWeight={600}>
                {trunc(d.model, 20)}
              </text>
            </g>
          </g>
        );
      })}
      <Labels p={props} routes={layout.routes} />
      <Annotations items={anns} theme={theme} h={h} selection={selection} layer="note" />
    </g>
  );
}

// ───────────── Vue Schéma visuel & flux
export function FlowDiagram(props: DiagramProps & { layout: FlowLayout }) {
  const { project, theme, layout, h, selection } = props;
  const { devDim } = dimFns(props);
  const anns = project.annotations.filter((a) => a.view === 'flow');
  const codes = new Map<string, string[]>();
  for (const s of project.sources) {
    if (!codes.has(s.deviceId)) codes.set(s.deviceId, []);
    codes.get(s.deviceId)!.push(s.code);
  }
  const conns = new Map(project.connections.map((c) => [c.id, c]));
  return (
    <g fontFamily={FONT}>
      <ArrowDefs />
      <Annotations items={anns} theme={theme} h={h} selection={selection} layer="zone" />
      <Wires p={props} routes={layout.routes} arrows endDots={false} />
      {[...layout.nodes.values()].map((n) => {
        const d = n.device;
        const sel = selection?.kind === 'device' && selection.id === d.id;
        const col = theme.role[d.role];
        const code = codes.get(d.id)?.join(' · ');
        return (
          <g
            key={d.id}
            transform={`translate(${n.x},${n.y})`}
            opacity={devDim(d.id) ? 0.35 : 1}
            data-device={d.id}
            onPointerEnter={h?.hover ? () => h.hover!({ kind: 'device', id: d.id }) : undefined}
            onPointerLeave={h?.hover ? () => h.hover!(null) : undefined}
            onDoubleClick={h?.devDouble ? () => h.devDouble!(d.id) : undefined}
          >
            <rect x={1.5} y={3} width={n.w} height={n.h} rx={14} fill={theme.dark ? '#000' : '#0f172a'} opacity={theme.dark ? 0.35 : 0.05} />
            <rect
              width={n.w}
              height={n.h}
              rx={14}
              fill={theme.card}
              stroke={sel ? theme.accent : theme.cardBorder}
              strokeWidth={sel ? 2.2 : 1}
              style={{ cursor: h ? 'grab' : undefined }}
              onPointerDown={h?.devDown ? (e) => h.devDown!(e, d.id) : undefined}
            />
            <g pointerEvents="none">
              <rect x={n.w / 2 - 26} y={12} width={52} height={44} rx={10} fill={theme.roleSoft[d.role]} />
              <DeviceIcon type={d.visualType} x={n.w / 2 - 17} y={17} size={34} color={col} />
              <text x={n.w / 2} y={74} fontSize={12.5} fontWeight={700} fill={theme.text} textAnchor="middle">
                {trunc(d.name, 26)}
              </text>
              <text x={n.w / 2} y={89} fontSize={10.5} fontWeight={600} fill={col} textAnchor="middle">
                {trunc(d.model, 28)}
              </text>
              <text x={n.w / 2} y={102} fontSize={9.4} fill={theme.muted} textAnchor="middle">
                {trunc(d.brand, 30)}
              </text>
              {n.h > NODE_ZONE_MIN && (
                <text x={n.w / 2} y={n.h - 9} fontSize={9} fill={theme.faint} textAnchor="middle" letterSpacing={0.3}>
                  {trunc((d.zone || '').toUpperCase(), 28)}
                </text>
              )}
              {code && (
                <g>
                  <rect x={-6} y={-10} width={code.length * 6.3 + 14} height={19} rx={9.5} fill={theme.dark ? '#e2e8f0' : '#0f172a'} />
                  <text x={1} y={3.5} fontSize={9.6} fontWeight={700} fill={theme.dark ? '#0f172a' : '#fff'} letterSpacing={0.4}>
                    {code}
                  </text>
                </g>
              )}
              {n.anchors.map((a) => {
                const c = conns.get(a.connId);
                if (!c) return null;
                const col = sig(c.signalType).color;
                const ax = a.x - n.x;
                const ay = a.y - n.y;
                const port = d.ports.find((pp) => pp.id === (a.role === 'out' ? c.from.portId : c.to.portId));
                const raw = port?.label ?? '';
                const hasDir = /\b(IN|OUT|INPUT|OUTPUT|ENTR|SORTIE)/i.test(raw);
                const txt = trunc(hasDir ? raw : `${a.role === 'in' ? 'IN' : 'OUT'} · ${raw}`, 14);
                const outside = a.side === 'right';
                return (
                  <g key={a.connId + a.role}>
                    {props.opts.showPortLabels &&
                      [true, false].map((halo) => (
                        <text
                          key={String(halo)}
                          x={outside ? ax + 6 : ax - 6}
                          y={a.role === 'out' ? ay - 4.5 : ay + 11.5}
                          fontSize={7.8}
                          fontWeight={600}
                          fill={halo ? 'none' : col}
                          textAnchor={outside ? 'start' : 'end'}
                          stroke={halo ? theme.bg : undefined}
                          strokeWidth={halo ? 3 : undefined}
                          strokeLinejoin="round"
                        >
                          {txt}
                        </text>
                      ))}
                    <circle cx={ax} cy={ay} r={3.4} fill={a.role === 'out' ? col : theme.card} stroke={col} strokeWidth={1.5} />
                  </g>
                );
              })}
              {/* repères ENTRÉES / SORTIES sur les flancs du bloc */}
              {n.anchors.some((a) => a.role === 'in') && (
                <text x={7} y={n.h - 9} fontSize={7.4} fontWeight={800} fill={theme.faint} letterSpacing={0.6}>
                  IN
                </text>
              )}
              {n.anchors.some((a) => a.role === 'out') && (
                <text x={n.w - 7} y={n.h - 9} fontSize={7.4} fontWeight={800} fill={theme.faint} letterSpacing={0.6} textAnchor="end">
                  OUT
                </text>
              )}
            </g>
          </g>
        );
      })}
      <Labels p={props} routes={layout.routes} />
      <Annotations items={anns} theme={theme} h={h} selection={selection} layer="note" />
    </g>
  );
}

const NODE_ZONE_MIN = 112;

// ───────────── Vue Baies (élévation rack 19")
/** Façade d'un accessoire de baie (panneau, obturateur, PDU…). */
function RackItemFace({ it, w, h, theme }: { it: RackItem; w: number; h: number; theme: DiagramTheme }) {
  const metal = theme.dark ? '#1f2937' : '#475569';
  const light = theme.dark ? '#334155' : '#64748b';
  const label = (
    <text x={8} y={Math.min(h / 2 + 3.5, 15)} fontSize={9} fontWeight={600} fill="#e2e8f0">
      {trunc(it.label, 30)}
    </text>
  );
  switch (it.kind) {
    case 'patch': {
      const n = Math.min(it.ports ?? 24, 48);
      const perRow = n > 24 ? Math.ceil(n / 2) : n;
      const rows = Math.ceil(n / perRow);
      const x0 = 120;
      const step = (w - x0 - 10) / perRow;
      return (
        <g>
          <rect width={w} height={h} rx={2} fill="#111827" />
          {label}
          {Array.from({ length: n }, (_, i) => {
            const r = Math.floor(i / perRow);
            const c = i % perRow;
            const cy = rows === 1 ? h / 2 : h / 2 - 4 + r * 8;
            return <rect key={i} x={x0 + c * step + step / 2 - 2.2} y={cy - 2.2} width={4.4} height={4.4} rx={0.8} fill="#94a3b8" />;
          })}
        </g>
      );
    }
    case 'pdu': {
      const n = Math.min(it.ports ?? 8, 16);
      const x0 = 120;
      const step = (w - x0 - 10) / n;
      return (
        <g>
          <rect width={w} height={h} rx={2} fill="#0f172a" />
          {label}
          {Array.from({ length: n }, (_, i) => (
            <rect key={i} x={x0 + i * step + step / 2 - 4} y={h / 2 - 5} width={8} height={10} rx={1.5} fill="#1e293b" stroke="#f59e0b" strokeWidth={1} />
          ))}
        </g>
      );
    }
    case 'cable':
      return (
        <g>
          <rect width={w} height={h} rx={2} fill={metal} />
          <rect x={w * 0.18} y={h / 2 - 3.5} width={w * 0.64} height={7} rx={3.5} fill="#0f172a" />
          <text x={8} y={h / 2 + 3.5} fontSize={9} fontWeight={600} fill="#e2e8f0">
            Passe-câbles
          </text>
        </g>
      );
    case 'vent':
      return (
        <g>
          <rect width={w} height={h} rx={2} fill={metal} />
          {Array.from({ length: 14 }, (_, i) => (
            <rect key={i} x={110 + i * ((w - 120) / 14)} y={4} width={3} height={h - 8} rx={1.5} fill="#0f172a" />
          ))}
          {label}
        </g>
      );
    case 'shelf':
      return (
        <g>
          <rect width={w} height={h} rx={2} fill="none" stroke={light} strokeDasharray="4 3" />
          <rect x={0} y={h - 6} width={w} height={6} fill={light} />
          <text x={8} y={h / 2 + 2} fontSize={9.5} fontWeight={600} fill={theme.dark ? '#cbd5e1' : '#e2e8f0'}>
            {trunc(it.label, 34)}
          </text>
        </g>
      );
    case 'drawer':
      return (
        <g>
          <rect width={w} height={h} rx={2} fill={metal} />
          <rect x={w / 2 - 40} y={h / 2 - 3} width={80} height={6} rx={3} fill="#0f172a" />
          {label}
        </g>
      );
    default:
      return (
        <g>
          <rect width={w} height={h} rx={2} fill={metal} />
          <text x={w / 2} y={h / 2 + 3.5} fontSize={9} fill="#cbd5e1" textAnchor="middle">
            {trunc(it.label, 30)}
          </text>
        </g>
      );
  }
}

export function RackDiagram(props: DiagramProps & { layout: RackLayout }) {
  const { theme, layout, h, selection, project } = props;
  const { devDim } = dimFns(props);
  const anns = project.annotations.filter((a) => a.view === 'rack');
  const rear = layout.face === 'rear';
  const usedU = (rackId: string) => {
    const s = new Set<number>();
    for (const d of layout.devices.values()) if (d.rackId === rackId) for (let k = d.u; k < d.u + d.units; k++) s.add(k);
    for (const g of layout.items.values()) if (g.item.rackId === rackId) for (let k = g.item.u; k < g.item.u + g.item.units; k++) s.add(k);
    return s.size;
  };
  const itemNode = (g: RackItemGeom, ghost: boolean) => {
    const sel = !ghost && selection?.kind === 'rackitem' && selection.id === g.item.id;
    return (
      <g key={(ghost ? 'g-' : '') + g.item.id} transform={`translate(${g.x},${g.y})`} opacity={ghost ? 0.22 : 1} pointerEvents={ghost ? 'none' : undefined}>
        <g pointerEvents="none">
          <RackItemFace it={g.item} w={g.w} h={g.h} theme={theme} />
        </g>
        {!ghost && (
          <rect
            x={0.5}
            y={0.5}
            width={g.w - 1}
            height={g.h - 1}
            rx={2}
            fill="transparent"
            stroke={g.conflict ? '#ef4444' : sel ? theme.accent : 'transparent'}
            strokeWidth={2.4}
            style={{ cursor: h ? 'grab' : undefined }}
            onPointerDown={h?.itemDown ? (e) => h.itemDown!(e, g.item.id) : undefined}
          />
        )}
      </g>
    );
  };
  return (
    <g fontFamily={FONT}>
      <Annotations items={anns} theme={theme} h={h} selection={selection} layer="zone" />
      {layout.racks.map((g) => {
        const used = usedU(g.rack.id);
        return (
          <g key={g.rack.id}>
            <text x={g.x + g.w / 2} y={g.y - 14} fontSize={15} fontWeight={700} fill={theme.text} textAnchor="middle">
              {g.rack.name}
              {rear ? ' — arrière' : ''}
            </text>
            <text x={g.x + g.w / 2} y={g.y + 2} fontSize={10.5} fill={theme.muted} textAnchor="middle">
              {`${g.rack.units}U · ${used}U occupés · ${g.rack.units - used}U libres${g.rack.zone ? ' · ' + g.rack.zone : ''}`}
            </text>
            <rect x={g.x - 6} y={g.y + 12} width={g.w + 12} height={g.h - 6} rx={8} fill={theme.dark ? '#05080d' : '#1e293b'} />
            <rect x={g.x} y={g.innerY} width={g.w} height={g.rack.units * UNIT_H} fill={theme.dark ? '#0d131c' : '#334155'} />
            {Array.from({ length: g.rack.units }, (_, i) => {
              const u = g.rack.units - i;
              const y = g.innerY + i * UNIT_H;
              return (
                <g key={u}>
                  <rect x={g.x + RAIL} y={y + 0.5} width={g.w - RAIL * 2} height={UNIT_H - 1} fill={theme.dark ? '#111923' : '#3d4b5f'} />
                  <text x={g.x + RAIL / 2} y={y + UNIT_H / 2 + 3.5} fontSize={9} fill="#94a3b8" textAnchor="middle" fontWeight={600}>
                    {u}
                  </text>
                  <text x={g.x + g.w - RAIL / 2} y={y + UNIT_H / 2 + 3.5} fontSize={9} fill="#94a3b8" textAnchor="middle" fontWeight={600}>
                    {u}
                  </text>
                  <circle cx={g.x + RAIL - 6} cy={y + UNIT_H / 2} r={1.6} fill="#64748b" />
                  <circle cx={g.x + g.w - RAIL + 6} cy={y + UNIT_H / 2} r={1.6} fill="#64748b" />
                </g>
              );
            })}
          </g>
        );
      })}
      {layout.ghosts.map((g) => itemNode(g, true))}
      {[...layout.items.values()].map((g) => itemNode(g, false))}
      {[...layout.devices.values()].map((dg) => {
        const d = dg.device;
        const sel = selection?.kind === 'device' && selection.id === d.id;
        const col = theme.role[d.role];
        const big = dg.units >= 2;
        // face arrière : connecteurs colorés par type de signal
        const ports = d.ports.slice(0, 40);
        const cStep = Math.min(9, (dg.w - 150) / Math.max(1, ports.length));
        return (
          <g
            key={d.id}
            transform={`translate(${dg.x},${dg.y})`}
            opacity={devDim(d.id) ? 0.35 : 1}
            data-device={d.id}
            onPointerEnter={h?.hover ? () => h.hover!({ kind: 'device', id: d.id }) : undefined}
            onPointerLeave={h?.hover ? () => h.hover!(null) : undefined}
          >
            <rect
              x={0.5}
              y={0.5}
              width={dg.w - 1}
              height={dg.h - 1}
              rx={3}
              fill={rear ? (theme.dark ? '#1e293b' : '#e2e8f0') : theme.card}
              stroke={dg.conflict ? '#ef4444' : sel ? theme.accent : theme.cardBorder}
              strokeWidth={dg.conflict || sel ? 2.4 : 1}
              style={{ cursor: h ? 'grab' : undefined }}
              onPointerDown={h?.devDown ? (e) => h.devDown!(e, d.id) : undefined}
            />
            {rear ? (
              <g pointerEvents="none">
                <text x={8} y={big ? 15 : dg.h / 2 + 3.5} fontSize={10} fontWeight={700} fill={theme.text}>
                  {trunc(d.name, 20)}
                </text>
                {ports.map((pt, i) => (
                  <circle key={pt.id} cx={dg.w - 10 - (ports.length - 1 - i) * cStep} cy={big ? dg.h / 2 + 6 : dg.h / 2} r={Math.min(3.2, cStep / 2 - 0.6)} fill={sig(pt.signalType).color} />
                ))}
              </g>
            ) : (
              <g pointerEvents="none">
                <rect x={0.5} y={0.5} width={6} height={dg.h - 1} fill={col} />
                <DeviceIcon type={d.visualType} x={14} y={dg.h / 2 - (big ? 12 : 8)} size={big ? 24 : 16} color={col} />
                <text x={big ? 46 : 38} y={big ? dg.h / 2 - 2 : dg.h / 2 + 4} fontSize={big ? 12.5 : 11} fontWeight={700} fill={theme.text}>
                  {trunc(d.name, big ? 26 : 22)}
                </text>
                {big ? (
                  <text x={46} y={dg.h / 2 + 13} fontSize={10} fill={theme.muted}>
                    {trunc(`${d.brand} ${d.model}`, 34)}
                  </text>
                ) : (
                  <text x={dg.w - 52} y={dg.h / 2 + 4} fontSize={9.5} fill={theme.muted} textAnchor="end">
                    {trunc(d.model, 14)}
                  </text>
                )}
                <text x={dg.w - 8} y={big ? 15 : dg.h / 2 + 4} fontSize={9} fontWeight={700} fill={dg.conflict ? '#ef4444' : theme.faint} textAnchor="end">
                  {dg.units > 1 ? `U${dg.u}–${dg.u + dg.units - 1}` : `U${dg.u}`}
                </text>
              </g>
            )}
          </g>
        );
      })}
      <Annotations items={anns} theme={theme} h={h} selection={selection} layer="note" />
    </g>
  );
}
