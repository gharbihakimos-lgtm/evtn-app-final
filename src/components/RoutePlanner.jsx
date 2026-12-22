import React, { useState } from 'react';
import { MapPin, Navigation } from 'lucide-react';
import { useStations } from '../context/StationsContext';

const RoutePlanner = () => {
  const [provider, setProvider] = useState('google');
  const { selectedStation } = useStations();

  const handlePlanRoute = (e) => {
    e.preventDefault();
    if (!selectedStation || !Number.isFinite(Number(selectedStation.lat)) || !Number.isFinite(Number(selectedStation.lng))) return;
    const destination = `${selectedStation.lat},${selectedStation.lng}`;
    const routeWindow = window.open('about:blank', '_blank');
    const openRoute = (origin = '') => {
      const url = provider === 'waze'
        ? `https://waze.com/ul?ll=${encodeURIComponent(destination)}&navigate=yes`
        : `https://www.google.com/maps/dir/?api=1${origin ? `&origin=${encodeURIComponent(origin)}` : ''}&destination=${encodeURIComponent(destination)}&travelmode=driving`;
      if (routeWindow) routeWindow.location.href = url;
      else window.location.href = url;
    };
    if (!navigator.geolocation) return openRoute();
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => openRoute(`${coords.latitude},${coords.longitude}`),
      () => openRoute(),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  return (
    <div className="sidebar" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="sidebar-header" style={{ borderBottom: '1px solid var(--border)', paddingBottom: '1rem' }}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Navigation size={22} color="var(--primary)" /> 
          Itinéraire
        </h2>
      </div>

      <div style={{ padding: '1.5rem', flex: 1, overflowY: 'auto' }}>
        <form onSubmit={handlePlanRoute} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="form-group">
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <MapPin size={16} color="var(--primary)" /> Arrivée
            </label>
            <div style={{ color: 'var(--text-secondary)', padding: '0.8rem', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '8px' }}>
              {selectedStation ? selectedStation.name : 'Sélectionnez une borne sur la carte pour définir l’arrivée.'}
            </div>
          </div>

          <div className="form-group">
            <label>Application GPS</label>
            <select value={provider} onChange={(e) => setProvider(e.target.value)} style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
              <option value="google">Google Maps</option>
              <option value="waze">Waze</option>
            </select>
          </div>

          <button type="submit" disabled={!selectedStation} className="btn-primary" style={{ padding: '1rem', justifyContent: 'center', fontSize: '1rem', marginTop: '0.5rem', opacity: selectedStation ? 1 : 0.5 }}>
            <Navigation size={18} /> Ouvrir l’itinéraire
          </button>
        </form>
      </div>
    </div>
  );
};

export default RoutePlanner;
