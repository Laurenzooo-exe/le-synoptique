import type { Role } from '../types';

export interface DiagramTheme {
  dark: boolean;
  bg: string;
  grid: string;
  card: string;
  cardBorder: string;
  text: string;
  muted: string;
  faint: string;
  divider: string;
  portFree: string;
  accent: string;
  labelText: string;
  noteFill: string;
  noteText: string;
  role: Record<Role, string>;
  roleSoft: Record<Role, string>;
}

export const LIGHT: DiagramTheme = {
  dark: false,
  bg: '#f6f7f9',
  grid: '#e3e6eb',
  card: '#ffffff',
  cardBorder: '#d5dae1',
  text: '#0f172a',
  muted: '#64748b',
  faint: '#94a3b8',
  divider: '#eef0f3',
  portFree: '#ffffff',
  accent: '#0ea5e9',
  labelText: '#ffffff',
  noteFill: '#fef9c3',
  noteText: '#713f12',
  role: { source: '#2563eb', transport: '#059669', processing: '#7c3aed', distribution: '#dc2626' },
  roleSoft: { source: '#e8effe', transport: '#e3f6ef', processing: '#f0eafe', distribution: '#fdeaea' },
};

export const DARK: DiagramTheme = {
  dark: true,
  bg: '#0b1018',
  grid: '#172030',
  card: '#131b27',
  cardBorder: '#2a3648',
  text: '#e5e9f0',
  muted: '#93a1b5',
  faint: '#64748b',
  divider: '#1e2938',
  portFree: '#131b27',
  accent: '#38bdf8',
  labelText: '#ffffff',
  noteFill: '#3b3413',
  noteText: '#fde68a',
  role: { source: '#60a5fa', transport: '#34d399', processing: '#a78bfa', distribution: '#f87171' },
  roleSoft: { source: '#16243d', transport: '#10291f', processing: '#221b3a', distribution: '#331a1d' },
};
