'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import DriverView from '@/components/DriverView';
import FleetView from '@/components/FleetView';
import TripsView from '@/components/TripsView';
import ChargingView from '@/components/ChargingView';
import ReportsView from '@/components/ReportsView';
import SettingsView from '@/components/SettingsView';
import GuaranteeView from '@/components/GuaranteeView';
import { SettingsProvider } from '@/lib/settingsContext';
import { TripHistoryProvider } from '@/lib/tripHistoryContext';
import { LastTripProvider } from '@/lib/lastTripContext';
import AppFooter from '@/components/AppFooter';

const HOME_TITLE = 'Dyaus RangeSure · AI range and cost-per-km for electric trucks';

const VIEWS = [
  { key: 'plan', title: 'Plan Trip', Component: DriverView },
  { key: 'guarantee', title: 'Route Guarantee', Component: GuaranteeView },
  { key: 'trips', title: 'Trip history', Component: TripsView },
  { key: 'fleet', title: 'Fleet', Component: FleetView },
  { key: 'charging', title: 'Charging', Component: ChargingView },
  { key: 'reports', title: 'Reports', Component: ReportsView },
  { key: 'settings', title: 'Settings', Component: SettingsView },
];

export default function Page() {
  const [active, setActive] = useState('plan');

  // Each view has its own address (#fleet), so Back, reload and shared links all work.
  useEffect(() => {
    const show = () => {
      const view = VIEWS.find((v) => `#${v.key}` === window.location.hash) || VIEWS[0];
      setActive(view.key);
      document.title = view.key === 'plan' ? HOME_TITLE : `${view.title} · Dyaus RangeSure`;
      window.scrollTo({ top: 0 });
    };
    show();
    window.addEventListener('hashchange', show);
    return () => window.removeEventListener('hashchange', show);
  }, []);
  const select = (key) => {
    window.location.hash = key;
  };

  return (
    <SettingsProvider>
      <TripHistoryProvider>
        <LastTripProvider>
          <div className="flex min-h-screen bg-background">
            <a
              href="#main"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('main').focus();
              }}
              className="sr-only z-[70] rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
            >
              Skip to content
            </a>
            <Sidebar active={active} onSelect={select} />
            <main id="main" tabIndex={-1} className="outline-none min-w-0 flex-1 overflow-x-hidden px-4 pb-24 pt-20 sm:px-6 lg:pb-6 lg:pt-6">
              {/* Every view stays mounted and is only hidden, so a planned trip, a fleet run or
                  a charger search survives switching tabs and coming back. */}
              {VIEWS.map(({ key, Component }) => (
                <section key={key} hidden={active !== key} aria-hidden={active !== key}>
                  <Component onNavigate={select} active={active === key} />
                </section>
              ))}
              <AppFooter />
            </main>
          </div>
        </LastTripProvider>
      </TripHistoryProvider>
    </SettingsProvider>
  );
}
