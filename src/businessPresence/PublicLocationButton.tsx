import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { Modal } from '../components/Modal';
import { mapLinks } from './model';
import type { Location } from './model';

export function PublicLocationButton({ name, address, location }: {
  name: string; address: string; location: Location;
}) {
  const [open, setOpen] = useState(false);
  const links = mapLinks(location);
  if (!links) return null;
  return <>
    <button className="button button--secondary" type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <MapPin aria-hidden="true" />Localização
    </button>
    {open && <Modal title={`Localização de ${name}`} onClose={() => setOpen(false)}>
      <p className="public-location-address">{address}</p>
      <a className="button button--primary" href={links.google} target="_blank" rel="noopener noreferrer">
        Como chegar <ArrowUpRight size={16} aria-hidden="true" />
      </a>
      <LocationMap address={address} name={name} />
    </Modal>}
  </>;
}

function LocationMap({ address, name }: { address: string; name: string }) {
  const key = import.meta.env.VITE_MAPS_API_KEY?.trim();
  const frame = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>(
    () => key && navigator.onLine ? 'loading' : 'failed',
  );
  useEffect(() => {
    if (status !== 'loading') return;
    const timer = window.setTimeout(() => setStatus('failed'), 12_000);
    return () => window.clearTimeout(timer);
  }, [status]);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const unavailable = () => setStatus('failed');
    element.addEventListener('error', unavailable);
    window.addEventListener('offline', unavailable);
    return () => {
      element.removeEventListener('error', unavailable);
      window.removeEventListener('offline', unavailable);
    };
  }, []);
  if (!key || status === 'failed') {
    return <p className="field-help public-location-map-status" role="status">Mapa indisponível. Use Como chegar para abrir o endereço no Google Maps.</p>;
  }
  const params = new URLSearchParams({ key, q: address });
  return <div className="public-location-map">
    {status === 'loading' && <p className="field-help" role="status">Carregando mapa…</p>}
    <iframe ref={frame} src={`https://www.google.com/maps/embed/v1/place?${params}`}
      title={`Mapa de ${name}`} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
      onLoad={() => setStatus('loaded')} />
  </div>;
}
