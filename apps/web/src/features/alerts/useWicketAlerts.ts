import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { alertsUntil, AlertsError, turnOffAlerts, turnOnAlerts } from '../../lib/wicket-alerts';

export function useWicketAlerts(matchId: string) {
  const [until, setUntil] = useState(() => alertsUntil(matchId));
  useEffect(() => setUntil(alertsUntil(matchId)), [matchId]);
  // Alerts end by themselves; the button follows.
  useEffect(() => {
    if (!until) return;
    const t = setTimeout(() => setUntil(null), Math.max(0, Date.parse(until) - Date.now()));
    return () => clearTimeout(t);
  }, [until]);
  const toggle = useMutation({
    mutationFn: async (): Promise<string | null> => (until ? (await turnOffAlerts(matchId), null) : turnOnAlerts(matchId)),
    onSuccess: setUntil,
    onError: () => setUntil(alertsUntil(matchId)),
  });
  return {
    until,
    toggle: () => toggle.mutate(),
    pending: toggle.isPending,
    /** Set right after turning alerts on in this visit, to confirm it once. */
    justOn: toggle.isSuccess && toggle.data === until ? until : null,
    error: toggle.error instanceof AlertsError ? toggle.error.message : toggle.error ? errorMessage(toggle.error) : null,
  };
}
