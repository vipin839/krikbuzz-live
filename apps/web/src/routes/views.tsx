import * as Tabs from '@radix-ui/react-tabs';
import { useState } from 'react';
import { Card } from '../components/ui/Card';
import { AskPanel } from '../features/ask/AskPanel';
import { ChatPanel } from '../features/chat/ChatPanel';
import { BallFeed } from '../features/commentary/BallFeed';
import { Leaderboard } from '../features/leaderboard/Leaderboard';
import { MyPredictions, PredictionCard } from '../features/predictions/PredictionCard';
import { ScorecardView } from '../features/scorecard/ScorecardView';
import { InningsSummaries } from '../features/summaries/InningsSummaries';
import { cn } from '../lib/cn';
import { useMatchId } from './MatchLayout';

const grid = 'grid gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]';

export function LiveView() {
  const matchId = useMatchId();
  const [tab, setTab] = useState('feed');
  return (
    <div className={grid}>
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <Card aria-label="Match details">
          <Tabs.Root value={tab} onValueChange={setTab}>
            <Tabs.List aria-label="Match details" className="flex gap-1 border-b border-line px-2 sm:px-3">
              {[
                ['feed', 'Ball by ball'],
                ['scorecard', 'Scorecard'],
              ].map(([v, label]) => (
                <Tabs.Trigger
                  key={v}
                  value={v!}
                  className={cn(
                    'relative h-12 px-3 text-sm font-medium text-muted transition-colors hover:text-ink',
                    'data-[state=active]:text-ink data-[state=active]:after:absolute data-[state=active]:after:inset-x-3 data-[state=active]:after:bottom-0 data-[state=active]:after:h-0.5 data-[state=active]:after:rounded-full data-[state=active]:after:bg-accent',
                  )}
                >
                  {label}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            <Tabs.Content value="feed" className="focus-visible:outline-none">
              <BallFeed matchId={matchId} />
            </Tabs.Content>
            <Tabs.Content value="scorecard" className="focus-visible:outline-none">
              <ScorecardView matchId={matchId} />
            </Tabs.Content>
          </Tabs.Root>
        </Card>
        <InningsSummaries matchId={matchId} />
      </div>
      <aside aria-label="Predict and chat" className="hidden min-w-0 space-y-4 sm:space-y-6 lg:block">
        <PredictionCard matchId={matchId} />
        <ChatPanel matchId={matchId} />
      </aside>
    </div>
  );
}

export function PredictView() {
  const matchId = useMatchId();
  return (
    <div className={grid}>
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <PredictionCard matchId={matchId} />
        <MyPredictions matchId={matchId} />
      </div>
      <aside aria-label="Leaderboard" className="min-w-0">
        <Leaderboard matchId={matchId} limit={10} />
      </aside>
    </div>
  );
}

export function LeaderboardView() {
  const matchId = useMatchId();
  return (
    <div className={grid}>
      <div className="min-w-0">
        <Leaderboard matchId={matchId} />
      </div>
      <aside aria-label="Predict" className="min-w-0">
        <PredictionCard matchId={matchId} />
      </aside>
    </div>
  );
}

export function ChatView() {
  const matchId = useMatchId();
  return (
    <div className="mx-auto max-w-2xl">
      <ChatPanel matchId={matchId} />
    </div>
  );
}

export function AskView() {
  const matchId = useMatchId();
  return (
    <div className={grid}>
      <div className="min-w-0">
        <AskPanel matchId={matchId} />
      </div>
      <aside aria-label="Innings summaries" className="min-w-0 space-y-4 sm:space-y-6">
        <InningsSummaries matchId={matchId} limit={4} />
      </aside>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-2xl font-semibold text-ink">
        Not <span className="font-normal text-muted">found</span>
      </h1>
      <p className="mt-2 text-ink-2">That page doesn't exist.</p>
      <a href="/match/demo" className="mt-6 inline-flex h-11 items-center rounded-full bg-ink px-5 text-sm font-medium text-white hover:bg-ink-2">
        Go to the live match
      </a>
    </div>
  );
}
