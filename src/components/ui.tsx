'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, CircleX, LoaderCircle, TriangleAlert, X } from 'lucide-react';
import type { Difficulty, TrailStatus } from '@/types';
import type { CheckStatus } from '@/lib/expedition/checklist';
import { DIFFICULTY_LABEL, STATUS_LABEL } from '@/lib/geo/format';

export function Note({ tone = 'warn', title, children, icon, action }: {
  tone?: 'warn' | 'danger' | 'plain'; title?: string; children?: ReactNode; icon?: ReactNode; action?: ReactNode;
}) {
  return (
    <div className={`note ${tone === 'warn' ? '' : tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      {icon ?? <TriangleAlert size={22} aria-hidden />}
      <div>{title && <b>{title}</b>}{children}</div>
      {action}
    </div>
  );
}

const LEVEL: Record<Difficulty, number> = { unknown: 0, easy: 1, moderate: 2, hard: 3, expert: 4 };
export function DifficultyTag({ value, estimated }: { value: Difficulty; estimated: boolean }) {
  return (
    <span className="tag">
      <span className="blazes" aria-hidden>{[1, 2, 3, 4].map((n) => <i key={n} className={n <= LEVEL[value] ? 'on' : ''} />)}</span>
      {DIFFICULTY_LABEL[value]}{estimated && value !== 'unknown' ? ' (estimada)' : ''}
    </span>
  );
}
export const StatusTag = ({ value }: { value: TrailStatus }) => <span className={`tag ${value}`}>{STATUS_LABEL[value]}</span>;

export function CheckIcon({ status }: { status: CheckStatus }) {
  const p = { size: 28, 'aria-hidden': true, className: status } as const;
  const label = { ok: 'Certo', warn: 'Atenção', fail: 'Falta', pending: 'Verificando' }[status];
  return (
    <span>
      {status === 'ok' ? <CircleCheck {...p} /> : status === 'fail' ? <CircleX {...p} /> : status === 'warn' ? <CircleAlert {...p} /> : <LoaderCircle {...p} className="pending spin" />}
      <span className="vh">{label}: </span>
    </span>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current;
    el?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current?.();
      if (e.key !== 'Tab' || !el) return;
      const f = el.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input,textarea');
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); before?.focus?.(); };
  }, []);
  return (
    <div className="modal" onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="row">
          <h2 className="fill">{title}</h2>
          {onClose && <button className="ghost" onClick={onClose} aria-label="Fechar"><X size={26} /></button>}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Options<T extends string | number>({ legend, value, options, onChange }: {
  legend: string; value: readonly T[]; options: readonly (readonly [T, ReactNode])[]; onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className={`opts ${options.length % 3 ? 'two' : ''}`}>
        {options.map(([v, label]) => (
          <button key={v} type="button" className="opt" aria-pressed={value.includes(v)} onClick={() => onChange(v)}>{label}</button>
        ))}
      </div>
    </fieldset>
  );
}

export function Metric({ label, children, minor, wide }: { label: string; children: ReactNode; minor?: boolean; wide?: boolean }) {
  return <div className={`metric ${minor ? 'minor' : ''} ${wide ? 'wide' : ''}`}><dt>{label}</dt><dd>{children}</dd></div>;
}
