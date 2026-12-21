/**
 * Living design system: every token and kit component rendered from the same code the app uses,
 * so this page can never drift from the product. Route: /design-system
 */
import { CircleDot, Trophy } from 'lucide-react';
import { useState } from 'react';
import type { Ball, Bucket } from '@krikbuzz/shared';
import { BUCKETS } from '@krikbuzz/shared';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { LiveDot } from '../components/ui/LiveDot';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Skeleton } from '../components/ui/Skeleton';
import { TextField } from '../components/ui/TextField';
import { BallChip } from '../features/scoreboard/BallChip';

const COLORS: [string, string, string][] = [
  ['canvas', '#F6F5F1', 'Page background'],
  ['surface', '#FFFFFF', 'Cards'],
  ['subtle', '#F0EFEA', 'Stripes, inactive pills, skeletons'],
  ['line', '#E5E3DC', 'Borders, separators'],
  ['line-strong', '#D3D0C6', 'Input borders'],
  ['ink', '#1B1F1D', 'Primary text · 16.7:1'],
  ['ink-2', '#4A514D', 'Secondary text · 8.2:1'],
  ['muted', '#6A716D', 'Meta text · 5.0:1'],
  ['accent', '#1E7457', 'Live, links, focus · 5.7:1'],
  ['accent-soft', '#E2F0E9', 'Selected, six chip'],
  ['live', '#1F8A4C', 'Live dot'],
  ['danger', '#B3261E', 'Wicket, errors · 6.5:1'],
  ['danger-soft', '#FBE9E7', 'Error alert'],
  ['warning', '#8A5A0B', 'Extras, warnings · 5.9:1'],
  ['warning-soft', '#FBF1DC', 'Extras chip, warning alert'],
  ['info', '#2A5F96', 'Four chip, info · 6.6:1'],
  ['info-soft', '#E6EEF7', 'Info alert'],
];

const TYPE: [string, string, string][] = [
  ['Score', 'text-score font-semibold tracking-[-0.03em] tnum', '44 / semibold / tnum'],
  ['Page title', 'text-2xl font-semibold tracking-[-0.02em]', '24 / semibold'],
  ['Card title', 'text-base font-semibold', '16 / semibold + muted tail'],
  ['Body', 'text-[0.9375rem]', '15 / regular'],
  ['Small', 'text-sm', '14 / regular'],
  ['Meta', 'text-2xs text-muted', '12 / muted'],
  ['Label', 'text-2xs font-semibold tracking-wide uppercase text-muted', '12 / caps label'],
];

const base: Ball = {
  seq: 1, matchId: 'demo', cycle: 1, innings: 1, battingTeam: 'Konkan Cyclones', bowlingTeam: 'Thar Falcons', over: 1, ballInOver: 1, deliveryInOver: 1,
  batter: 'Aarav Mehta', nonStriker: 'Kabir Rao', bowler: 'Ayaan Sheikh', batterRuns: 0, extras: 0, extraType: null, runs: 0, isLegal: true, wicket: null,
  score: { runs: 0, wickets: 0, legalBalls: 1, overs: '0.1', runRate: 0, target: null }, commentary: null, commentaryStatus: 'ready', commentarySource: null, timestamp: '',
};
const SAMPLE_BALLS: Ball[] = [
  base,
  { ...base, seq: 2, batterRuns: 1, runs: 1 },
  { ...base, seq: 3, batterRuns: 4, runs: 4 },
  { ...base, seq: 4, batterRuns: 6, runs: 6 },
  { ...base, seq: 5, extraType: 'wide', extras: 1, runs: 1, isLegal: false },
  { ...base, seq: 6, extraType: 'no_ball', extras: 1, batterRuns: 4, runs: 5, isLegal: false },
  { ...base, seq: 7, extraType: 'leg_bye', extras: 1, runs: 1 },
  { ...base, seq: 8, wicket: { kind: 'caught', playerOut: 'Aarav Mehta', fielder: 'Om Pareek' } },
];

function Section({ id, title, muted, children }: { id: string; title: string; muted: string; children: React.ReactNode }) {
  return (
    <Card aria-labelledby={id}>
      <CardHeader id={id} title={title} muted={muted} />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

export default function DesignSystem() {
  const [bucket, setBucket] = useState<Bucket | null>('6-10');
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
          Design <span className="font-normal text-muted">system</span>
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-2">
          "A quiet scorebook": warm white, charcoal type, one muted emerald accent, colour only where it carries meaning. Everything below is rendered by the
          same components the live app uses. Tokens live in <code className="rounded bg-subtle px-1 [overflow-wrap:anywhere]">apps/web/src/styles/tokens.css</code>.
        </p>
      </header>

      <Section id="ds-color" title="Colour" muted="tokens">
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-3">
          {COLORS.map(([name, hex, use]) => (
            <li key={name} className="min-w-0 overflow-hidden rounded-sm border border-line">
              <span className="block h-14 border-b border-line" style={{ background: `var(--color-${name})` }} />
              <span className="block px-2.5 py-2">
                <span className="block text-sm font-medium text-ink">{name}</span>
                <span className="tnum block text-2xs text-muted">{hex}</span>
                <span className="block text-2xs text-ink-2">{use}</span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="ds-type" title="Type" muted="Inter Variable · tabular numbers">
          <ul className="space-y-3">
            {TYPE.map(([name, cls, spec]) => (
              <li key={name} className="flex min-w-0 items-baseline justify-between gap-4 border-b border-line pb-2 last:border-0">
                <span className={`min-w-0 truncate py-0.5 text-ink ${cls}`}>{name === 'Score' ? '187/4' : name}</span>
                <span className="shrink-0 text-2xs text-muted">{spec}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="ds-shape" title="Shape" muted="radius · shadow · motion">
          <div className="grid grid-cols-3 gap-3 text-center text-2xs text-ink-2">
            {['sm · 8', 'md · 12', 'lg · 16'].map((r, i) => (
              <div key={r}>
                <div className={`h-16 border border-line-strong bg-subtle ${['rounded-sm', 'rounded-md', 'rounded-lg'][i]}`} />
                <p className="mt-1">radius {r}</p>
              </div>
            ))}
            <div>
              <div className="h-16 rounded-md bg-surface shadow-card ring-1 ring-line" />
              <p className="mt-1">shadow card</p>
            </div>
            <div>
              <div className="h-16 rounded-md bg-surface shadow-raised" />
              <p className="mt-1">shadow raised</p>
            </div>
            <div>
              <div className="grid h-16 place-items-center rounded-md bg-subtle">
                <span key={bucket} className="animate-enter text-sm font-medium text-ink">enter · 280ms</span>
              </div>
              <p className="mt-1">motion (off when reduced)</p>
            </div>
          </div>
        </Section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="ds-actions" title="Actions" muted="buttons · segmented">
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button>Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button loading>Saving</Button>
              <Button disabled>Disabled</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm">Small primary</Button>
              <Button size="sm" variant="secondary">
                Small secondary
              </Button>
            </div>
            <SegmentedControl label="Prediction bucket" options={BUCKETS.map((b) => ({ value: b, label: b, hint: { '0-5': 'quiet over', '6-10': 'steady', '11+': 'big over' }[b] }))} value={bucket} onChange={setBucket} />
            <SegmentedControl label="Locked example" options={BUCKETS.map((b) => ({ value: b, label: b }))} value="11+" onChange={() => {}} disabled size="sm" />
          </div>
        </Section>

        <Section id="ds-status" title="Status" muted="chips · balls · live">
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Chip tone="accent">
                <LiveDot /> LIVE
              </Chip>
              <Chip>neutral</Chip>
              <Chip tone="accent">accent</Chip>
              <Chip tone="info">info</Chip>
              <Chip tone="warning">warning</Chip>
              <Chip tone="danger">danger</Chip>
            </div>
            <div>
              <p className="mb-2 text-2xs font-semibold tracking-wide text-muted uppercase">Deliveries — symbol first, colour second</p>
              <ol className="flex flex-wrap gap-1.5">
                {SAMPLE_BALLS.map((b) => (
                  <li key={b.seq}>
                    <BallChip ball={b} />
                  </li>
                ))}
              </ol>
            </div>
            <div className="flex flex-wrap gap-2 text-2xs font-semibold">
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent-soft px-2.5 text-accent-strong">
                <LiveDot /> Live
              </span>
              <span className="inline-flex h-8 items-center rounded-full bg-warning-soft px-2.5 text-warning">Reconnecting</span>
              <span className="inline-flex h-8 items-center rounded-full bg-danger-soft px-2.5 text-danger">Offline</span>
            </div>
          </div>
        </Section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="ds-forms" title="Forms" muted="fields · validation">
          <div className="space-y-4">
            <TextField label="Display name" hint="Shown on the leaderboard and in chat." defaultValue="Vihaan" />
            <TextField label="Email" defaultValue="not-an-email" error="Enter a valid email address." />
            <TextField label="Password" type="password" revealable defaultValue="secret-password" />
          </div>
        </Section>

        <Section id="ds-feedback" title="Feedback" muted="alerts · loading · empty">
          <div className="space-y-3">
            <Alert tone="info">The AI model is offline, so answers come straight from match data.</Alert>
            <Alert tone="warning">You're sending messages too fast. Try again in 6s.</Alert>
            <Alert tone="danger" action={<Button size="sm" variant="secondary">Retry</Button>}>
              Couldn't load the scorecard.
            </Alert>
            <div className="space-y-2 rounded-sm border border-line p-3">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-1/2" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-sm border border-line">
                <EmptyState icon={CircleDot} title="Waiting for the first ball" />
              </div>
              <div className="rounded-sm border border-line">
                <EmptyState icon={Trophy} title="No points yet" />
              </div>
            </div>
          </div>
        </Section>
      </div>
    </div>
  );
}
