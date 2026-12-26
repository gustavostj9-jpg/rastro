'use client';
import { Layers, LocateFixed, MapPinPlus, Siren } from 'lucide-react';
import { GpsPill, turnOnGps } from '@/components/GpsPill';
import { openModal, useUi } from '@/components/ui-store';

export function MapFabs({ marker = true }: { marker?: boolean }) {
  const follow = useUi((s) => s.follow);
  return (
    <div className="fabs">
      {marker && <button className="icon-btn" onClick={() => openModal('marker')} aria-label="Marcar ponto"><MapPinPlus size={27} /></button>}
      <button className="icon-btn" aria-pressed={follow} onClick={() => { turnOnGps(); useUi.setState({ follow: true }); }} aria-label="Centralizar em mim"><LocateFixed size={27} /></button>
    </div>
  );
}

export function MapScreen() {
  return (
    <>
      <div className="top">
        <GpsPill />
        <button className="icon-btn" onClick={() => openModal('legend')} aria-label="Legenda"><Layers size={23} /></button>
        <button className="icon-btn" onClick={() => openModal('emergency')} aria-label="Emergência" style={{ background: '#b81422', color: '#fff' }}><Siren size={24} /></button>
      </div>
      <MapFabs />
    </>
  );
}
