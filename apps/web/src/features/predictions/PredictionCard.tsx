import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock, Target } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Bucket, Prediction } from '@krikbuzz/shared';
import { BUCKETS } from '@krikbuzz/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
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
  const window = predictionWindowFor(latest, match.data);
  const [choice, setChoice] = useState<Bucket | null>(null);

  const forWindow = window ? mine.data?.predictions.find((p) => p.cycle === window.cycle && p.innings === window.innings && p.over === window.over) : undefined;
  const inPlay = latest ? mine.data?.predictions.find((p) => p.cycle === latest.cycle && p.innings === latest.innings && p.over === latest.over && p.status === 'pending') : undefined;
  const lastScored = mine.data?.predictions.find((p) => p.status === 'scored');

  // A new over opens: clear the previous selection.
  const windowKey = window ? `${window.cycle}-${window.innings}-${window.over}` : 'none';
  useEffect(() => {
    setChoice(null);
  }, [windowKey]);

  const submit = useMutation({
    mutationFn: (bucket: Bucket) =>
      api<{ prediction: Prediction }>(`/matches/${encodeURIComponent(matchId)}/predictions`, {
        method: 'POST',
        body: { innings: window!.innings, over: window!.over, bucket },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.myPredictions(matchId) }),
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'DUPLICATE_PREDICTION') void qc.invalidateQueries({ queryKey: keys.myPredictions(matchId) });
    },
  });
  useEffect(() => {
    submit.reset();
  }, [windowKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const ballsLeft = latest && window && window.innings === latest.innings && window.over === latest.over + 1 ? 6 - latest.ballInOver : null;
  const secondsLeft = ballsLeft !== null && match.data ? Math.round((ballsLeft * match.data.ballIntervalMs) / 1000) : null;

  return (
    <Card aria-labelledby="predict-title">
      <CardHeader
        id="predict-title"
        title="Predict"
        muted="the next over"
        action={window && <Chip tone="neutral" className="tnum">Inn {window.innings} · Over {window.over}</Chip>}
      />
      <CardBody className="space-y-4">
        {match.isPending ? (
          <Skeleton className="h-11 w-full rounded-full" />
        ) : !window ? (
          <p className="text-sm text-muted">Between games — predictions open again with the next game's first over.</p>
        ) : !user ? (
          <div className="space-y-3">
            <p className="text-sm text-ink-2">How many runs will over {window.over} produce? Exact bucket scores 10, the next bucket 3.</p>
            <Link to="/login" state={{ from: `/match/${matchId}/predict` }} className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-sm font-medium text-white hover:bg-ink-2">
              Sign in to predict
            </Link>
          </div>
        ) : forWindow ? (
          <div className="flex items-start gap-3 rounded-sm bg-accent-soft/60 p-3">
            <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />
            <p className="text-sm text-ink">
              Your pick for over {window.over}: <strong className="tnum">{forWindow.bucket} runs</strong>.
              <span className="block text-ink-2">It locks when the over starts and is scored as soon as it ends.</span>
            </p>
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (choice) submit.mutate(choice);
            }}
          >
            <p id="predict-help" className="text-sm text-ink-2">
              Runs in over {window.over}? Exact bucket <strong className="text-ink">10 pts</strong>, next bucket <strong className="text-ink">3 pts</strong>.
            </p>
            <SegmentedControl label={`Runs in over ${window.over}`} options={BUCKETS.map((b) => ({ value: b, label: b, hint: HINTS[b] }))} value={choice} onChange={setChoice} disabled={submit.isPending} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-2xs text-muted" aria-live="polite">
                {secondsLeft !== null ? `Locks in about ${secondsLeft}s (when over ${window.over} starts)` : `Locks when over ${window.over} starts`}
              </span>
              <Button type="submit" disabled={!choice} loading={submit.isPending}>
                Lock in prediction
              </Button>
            </div>
            {submit.isError && (
              <Alert tone={submit.error instanceof ApiError && submit.error.status === 409 ? 'warning' : 'danger'}>
                {submit.error instanceof ApiError && submit.error.code === 'PREDICTION_LOCKED'
                  ? `Too late — over ${window.over} has already started. Try the next one.`
                  : errorMessage(submit.error)}
              </Alert>
            )}
          </form>
        )}

        {user && inPlay && (
          <p className="flex items-center gap-2 text-sm text-ink-2">
            <Lock aria-hidden className="size-4 shrink-0 text-muted" />
            Over {inPlay.over} in progress — your pick <strong className="tnum text-ink">{inPlay.bucket}</strong> is locked.
          </p>
        )}
        {user && lastScored && <LastResult p={lastScored} />}
        {user && mine.isError && <Alert tone="danger">Couldn't load your predictions. {errorMessage(mine.error)}</Alert>}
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
        ) : list.length === 0 ? (
          <p className="text-sm text-muted">No predictions yet. Pick a bucket for the next over to get on the leaderboard.</p>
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
                  <Chip tone="warning">awaiting</Chip>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
