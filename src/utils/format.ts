import { FileCategory, RiskLevel } from '../types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatDate(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const CATEGORY_COLORS: Record<FileCategory, { label: string; color: string }> = {
  video: { label: 'Videos', color: '#f43f5e' },
  image: { label: 'Images', color: '#ec4899' },
  audio: { label: 'Audio', color: '#a855f7' },
  document: { label: 'Documents', color: '#3b82f6' },
  archive: { label: 'Archives & ISOs', color: '#f59e0b' },
  code: { label: 'Code & Dev', color: '#10b981' },
  executable: { label: 'Apps & Installers', color: '#06b6d4' },
  system: { label: 'System & Logs', color: '#64748b' },
  other: { label: 'Other', color: '#8b5cf6' },
};

export const RISK_STYLES: Record<
  RiskLevel,
  { bg: string; border: string; text: string; label: string }
> = {
  SAFE: {
    bg: 'rgba(16, 185, 129, 0.14)',
    border: 'rgba(16, 185, 129, 0.45)',
    text: '#34d399',
    label: 'SAFE TO DELETE',
  },
  CAUTION: {
    bg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.45)',
    text: '#fbbf24',
    label: 'CAUTION',
  },
  HIGH: {
    bg: 'rgba(249, 115, 22, 0.16)',
    border: 'rgba(249, 115, 22, 0.5)',
    text: '#fb923c',
    label: 'HIGH RISK',
  },
  CRITICAL: {
    bg: 'rgba(239, 68, 68, 0.18)',
    border: 'rgba(239, 68, 68, 0.55)',
    text: '#f87171',
    label: 'CRITICAL SYSTEM RISK',
  },
};
