import { WifiOff } from 'lucide-react';
import { useLiveMatch } from '../../hooks/useLiveMatch';
import { cn } from '../../lib/cn';
import { LiveDot } from '../ui/LiveDot';
import { Spinner } from '../ui/Spinner';

const labels = { connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting', offline: 'Offline' } as const;

/** Realtime state of the match socket. Text always present, so colour is never the only signal. */
export function ConnectionStatus({ matchId }: { matchId: string }) {
  const { status } = useLiveMatch(matchId);
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-2xs font-semibold',
        status === 'live' && 'bg-accent-soft text-accent-strong',
        (status === 'connecting' || status === 'reconnecting') && 'bg-warning-soft text-warning',
        status === 'offline' && 'bg-danger-soft text-danger',
      )}
    >
      {status === 'live' && <LiveDot />}
      {(status === 'connecting' || status === 'reconnecting') && <Spinner className="size-3" />}
      {status === 'offline' && <WifiOff aria-hidden className="size-3.5" />}
      {/* On the narrowest phones the longer words would push the header out: the icon stays, the word is still read out. */}
      <span className={cn(status !== 'live' && 'max-[359px]:sr-only')}>{labels[status]}</span>
    </span>
  );
}
