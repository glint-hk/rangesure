'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { haversineKm } from '@/lib/utils';
import PlaceAutocomplete from './PlaceAutocomplete';

const RouteMap = dynamic(() => import('./RouteMap'), { ssr: false });

const MIN_QUERY_LENGTH = 3;
const DEBOUNCE_MS = 450;

export default function ChargingView() {
  const [place, setPlace] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [center, setCenter] = useState(null);
  const [stations, setStations] = useState([]);
  const [searched, setSearched] = useState(false);
  const requestId = useRef(0);
  const debounceRef = useRef(null);

  // Guarded by requestId so a slow response from an earlier keystroke can never
  // overwrite the result of a more recent one.
  const runSearch = async (query) => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    setSearched(true);

    try {
      const geoRes = await fetch('/api/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ place: query }),
      });
      const geo = await geoRes.json();
      if (id !== requestId.current) return; // superseded by a newer search
      if (!geoRes.ok) throw new Error(geo.error || 'Location lookup failed.');
      setCenter([geo.lat, geo.lon]);

      const chargeRes = await fetch('/api/charging', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat: geo.lat, lon: geo.lon, distance_km: 50 }),
      });
      const chargeData = await chargeRes.json();
      if (id !== requestId.current) return;
      if (!chargeRes.ok) throw new Error(chargeData.error || 'Charger lookup failed.');
      setStations(chargeData.stations || []);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err.message || 'Something went wrong. Please try again.');
      setStations([]);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  // Debounced search-as-you-type — waits for a pause in typing so every keystroke
  // doesn't fire a request, and requires a few characters before bothering ORS at all.
  useEffect(() => {
    const query = place.trim();
    clearTimeout(debounceRef.current);

    if (query.length < MIN_QUERY_LENGTH) {
      requestId.current += 1; // invalidate any in-flight search
      setLoading(false);
      setSearched(false);
      setError(null);
      setStations([]);
      setCenter(null);
      return;
    }

    debounceRef.current = setTimeout(() => runSearch(query), DEBOUNCE_MS);
    return () => clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place]);

  // Nearest-first: each charger gets its haversine distance from the searched place,
  // shown on the card and used to sort the list.
  const sortedStations = useMemo(() => {
    if (!center || !stations.length) return stations;
    const [centerLat, centerLon] = center;
    return stations
      .map((s) => ({ ...s, distance_km: haversineKm(centerLat, centerLon, s.lat, s.lon) }))
      .sort((a, b) => a.distance_km - b.distance_km);
  }, [stations, center]);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5">
        <h2 className="font-display text-[30px] font-semibold leading-tight text-foreground">Charging network</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Find public chargers within about 50 km of a place, from Open Charge Map. Stations reported as not working
          are left out. Plan Trip uses the same data to plan stops along a route.
        </p>
      </div>
      <div className="relative mb-4">
        <PlaceAutocomplete
          value={place}
          onChange={setPlace}
          onEnter={() => {
            const query = place.trim();
            if (query.length < MIN_QUERY_LENGTH) return;
            clearTimeout(debounceRef.current);
            runSearch(query);
          }}
          placeholder="Type a city, e.g. Pune"
          inputClassName="h-10 w-full px-3.5 pr-10 text-[13.5px] rounded-lg border border-border bg-background/70 text-foreground shadow-[0_1px_1px_rgba(18,23,43,0.03)] outline-none transition-colors placeholder:text-muted-foreground/80 hover:border-[#d6d0c2] focus:border-accent/60 focus:ring-2 focus:ring-accent/20"
        />
        {loading && (
          <Loader2
            className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary"
            aria-hidden="true"
          />
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </div>
      )}

      {!searched && !error && (
        <Card className="mb-4 border-dashed p-5 text-sm text-muted-foreground">
          Start typing a city or area (at least 3 letters) to see charging stations nearby.
        </Card>
      )}
      {searched && !loading && !error && stations.length === 0 && (
        <Card className="mb-4 border-dashed p-5 text-sm text-muted-foreground">
          No charging stations found near "{place.trim()}".
        </Card>
      )}

      {(center || stations.length > 0) && (
        <div className="mb-4 h-[320px] overflow-hidden rounded-xl border border-border">
          <RouteMap
            positions={null}
            distanceKm={0}
            chargers={sortedStations}
            recommendedStop={null}
            center={center}
            emptyLabel="Search a location to see chargers"
          />
        </div>
      )}

      {sortedStations.length > 0 && (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {sortedStations.map((s) => (
            <li
              key={s.id ?? `${s.lat}-${s.lon}`}
              className="min-w-0 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground"
            >
              <div className="truncate font-medium" title={s.title}>
                {s.title}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {s.distance_km != null ? `${s.distance_km.toFixed(1)} km away` : ''}
                {s.town ? ` · ${s.town}` : ''}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded bg-surface-raised px-1.5 py-0.5 text-foreground">
                  {s.max_power_kw ? `Up to ${Math.round(s.max_power_kw)} kW` : 'Power not listed'}
                </span>
                {s.dc && <span className="rounded bg-primary/[0.08] px-1.5 py-0.5 text-primary">DC fast</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
