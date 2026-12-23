import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock, RefreshCw, Target } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Bucket, Prediction } from '@krikbuzz/shared';
import { BUCKETS } from '@krikbuzz/shared';
import { Alert } from '../../components/ui/Alert';
import { Button, buttonClass } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Skeleton } from '../../components/ui/Skeleton';
import { keys, useMatch, useMyPredictions } from '../../hooks/queries';
import { useCurrentOver, useLiveMatch } from '../../hooks/useLiveMatch';
import { api, ApiError, errorMessage } from '../../lib/api';
import { predictionWindowFor } from '../../lib/cricket';
import { useAuth } from '../../stores/auth';

const HINTS: Record<Bucket, string> = { '0-5': 'quiet over', '6-10': 'steady', '11+': 'big over' };

/** Next-over prediction: open → submitted → over in progress (locked) → scored. */
export function PredictionCard({ matchId }: { matchId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const match = useMatch(matchId);
  const live = useLiveMatch(matchId);
  const { latest } = useCurrentOver(live.balls);
  const mine = useMyPredictions(matchId);
  const openOver = predictionWindowFor(latest, match.data);
  const [choice, setChoice] = useState<Bucket | null>(null);
  const confirmRef = useRef<HTMLDivElement>(null);

  const forWindow = openOver ? mine.data?.predictions.find((p) => p.cycle === openOver.cycle && p.innings === openOver.innings && p.over === openOver.over) : undefined;
  const inPlay = latest ? mine.data?.predictions.find((p) => p.cycle === latest.cycle && p.innings === latest.innings && p.over === latest.over && p.status === 'pending') : undefined;
  const lastScored = mine.data?.predictions.find((p) => p.status === 'scored');

  // A new over opens: clear the previous selection.
  const windowKey = openOver ? `${openOver.cycle}-${openOver.innings}-${openOver.over}` : 'none';
  useEffect(() => {
    setChoice(null);
  }, [windowKey]);

  const submit = useMutation({
    mutationFn: (bucket: Bucket) =>
      api<{ prediction: Prediction }>(`/matches/${encodeURIComponent(matchId)}/predictions`, {
        method: 'POST',
        body: { innings: openOver!.innings, over: openOver!.over, bucket },
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.myPredictions(matchId) });
      confirmRef.current?.focus(); // keep keyboard/screen-reader users on the outcome
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'DUPLICATE_PREDICTION') void qc.invalidateQueries({ queryKey: keys.myPredictions(matchId) });
    },
  });
  useEffect(() => {
    submit.reset();
  }, [windowKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const ballsLeft = latest && openOver && openOver.innings === latest.innings && openOver.over === latest.over + 1 ? 6 - latest.ballInOver : null;
  const secondsLeft = ballsLeft !== null && match.data ? Math.round((ballsLeft * match.data.ballIntervalMs) / 1000) : null;

  return (
    <Card aria-labelledby="predict-title">
      <CardHeader
        id="predict-title"
        title="Predict"
        muted="the next over"
        action={openOver && <Chip tone="neutral" className="tnum">Inn {openOver.innings} · Over {openOver.over}</Chip>}
      />
      {/* Reserved height: loading → loaded → submitted must not push the page around (layout shift). */}
      <CardBody className="min-h-[11.5rem] space-y-4">
        {match.isPending ? (
          <Skeleton className="h-11 w-full rounded-full" />
        ) : match.isError && !match.data ? (
          <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => void match.refetch()}><RefreshCw aria-hidden className="size-4" />Retry</Button>}>
            Couldn't load the next over to predict. {errorMessage(match.error)}
          </Alert>
        ) : !openOver ? (
          <p className="text-sm text-muted">Between games — predictions open again with the next game's first over.</p>
        ) : !user ? (
          <div className="space-y-3">
            <p className="text-sm text-ink-2">How many runs in over {openOver.over}? The right range scores 10 points, the next one 3.</p>
            <Link to="/login" state={{ from: `/match/${matchId}/predict` }} className={buttonClass('primary', 'md')}>
              Sign in to predict
            </Link>
          </div>
        ) : forWindow ? (
          <div ref={confirmRef} tabIndex={-1} className="flex items-start gap-3 rounded-sm bg-accent-soft/60 p-3 focus-visible:outline-accent">
            <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />
            <p className="text-sm text-ink">
              Locked in for over {openOver.over}: <strong className="tnum">{forWindow.bucket} runs</strong>.
              <span className="block text-ink-2">Scored as soon as that over ends.</span>
            </p>
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (choice && !submit.isPending) submit.mutate(choice);
            }}
          >
            <p id="predict-help" className="text-sm text-ink-2">
              Right range <strong className="text-ink">10 pts</strong>, the next one <strong className="text-ink">3 pts</strong>.
            </p>
            <SegmentedControl
              label={`Runs in over ${openOver.over}`}
              describedBy="predict-help"
              options={BUCKETS.map((b) => ({ value: b, label: b, hint: HINTS[b] }))}
              value={choice}
              onChange={setChoice}
              disabled={submit.isPending}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-2xs text-muted">
                {secondsLeft !== null ? `Locks in about ${secondsLeft}s, when the over starts` : 'Locks when the over starts'}
              </span>
              <Button type="submit" disabled={!choice} loading={submit.isPending}>
                Lock in prediction
              </Button>
            </div>
            {submit.isError && (
              <Alert tone={submit.error instanceof ApiError && submit.error.status === 409 ? 'warning' : 'danger'}>
                {submit.error instanceof ApiError && submit.error.code === 'PREDICTION_LOCKED'
                  ? `Too late — over ${openOver.over} has already started. Try the next one.`
                  : errorMessage(submit.error)}
              </Alert>
            )}
          </form>
        )}

        {user && inPlay && !forWindow && (
          <p className="flex items-center gap-2 text-sm text-ink-2">
            <Lock aria-hidden className="size-4 shrink-0 text-muted" />
            Over {inPlay.over} in progress — your pick <strong className="tnum text-ink">{inPlay.bucket}</strong> is locked.
          </p>
        )}
        {user && lastScored && <LastResult p={lastScored} />}
      </CardBody>
    </Card>
  );
}

function LastResult({ p }: { p: Prediction }) {
  const pts = p.points ?? 0;
  return (
    <div className="flex items-start gap-3 border-t border-line pt-3 text-sm">
      <Target aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
      <p className="min-w-0 text-ink-2">
        Over {p.over}: <span className="tnum text-ink">{p.actualRuns} runs</span> ({p.actualBucket}). You picked <span className="tnum">{p.bucket}</span>{' '}
        <Chip tone={pts === 10 ? 'accent' : pts === 3 ? 'info' : 'neutral'} className="tnum ml-1">
          +{pts} pts
        </Chip>
      </p>
    </div>
  );
}

export function MyPredictions({ matchId }: { matchId: string }) {
  const { user } = useAuth();
  const mine = useMyPredictions(matchId);
  if (!user) return null;
  const list = mine.data?.predictions ?? [];
  return (
    <Card aria-labelledby="mine-title">
      <CardHeader id="mine-title" title="Your" muted="predictions" />
      <CardBody>
        {mine.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : mine.isError ? (
          <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => void mine.refetch()}><RefreshCw aria-hidden className="size-4" />Retry</Button>}>
            Couldn't load your predictions. {errorMessage(mine.error)}
          </Alert>
        ) : list.length === 0 ? (
          <EmptyState icon={Target} title="No predictions yet">
            Pick a range for the next over to get on the leaderboard.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="tnum min-w-0 truncate text-ink-2">
                  Game {p.cycle} · Inn {p.innings} · Over {p.over} — <span className="text-ink">{p.bucket}</span>
                </span>
                {p.status === 'scored' ? (
                  <Chip tone={p.points === 10 ? 'accent' : p.points === 3 ? 'info' : 'neutral'} className="tnum">
                    {p.actualRuns} runs · +{p.points}
                  </Chip>
                ) : p.status === 'void' ? (
                  <Chip>void</Chip>
                ) : (
                  <Chip>awaiting result</Chip>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
