import { Bell, BellRing } from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { clockTime } from '../../lib/cricket';
import type { useWicketAlerts } from './useWicketAlerts';

type Alerts = ReturnType<typeof useWicketAlerts>;

export function WicketAlertsButton({ alerts }: { alerts: Alerts }) {
  const on = Boolean(alerts.until);
  const Icon = on ? BellRing : Bell;
  return (
    <Button variant="ghost" size="sm" aria-pressed={on} aria-label="Wicket alerts" loading={alerts.pending} onClick={alerts.toggle}>
      {!alerts.pending && <Icon aria-hidden className={on ? 'size-4 text-accent' : 'size-4'} />}
      <span className="hidden sm:inline">Wicket alerts</span>
      <span className="hidden min-[22.5rem]:inline sm:hidden">Alerts</span>
      {on && <span className="text-accent">on</span>}
    </Button>
  );
}

export function WicketAlertsMessage({ alerts }: { alerts: Alerts }) {
  if (alerts.pending || (!alerts.error && !alerts.justOn)) return null;
  return (
    <div className="px-4 pt-3 sm:px-5">
      {alerts.error ? (
        <Alert tone="danger">{alerts.error}</Alert>
      ) : (
        <Alert>Wicket alerts are on until {clockTime(alerts.justOn!)}, even if you close this page.</Alert>
      )}
    </div>
  );
}
