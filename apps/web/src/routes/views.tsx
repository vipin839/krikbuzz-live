import * as Tabs from '@radix-ui/react-tabs';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { buttonClass } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useWicketAlerts } from '../features/alerts/useWicketAlerts';
import { WicketAlertsButton, WicketAlertsMessage } from '../features/alerts/WicketAlerts';
import { AskPanel } from '../features/ask/AskPanel';
import { ChatPanel } from '../features/chat/ChatPanel';
import { BallFeed } from '../features/commentary/BallFeed';
import { Leaderboard } from '../features/leaderboard/Leaderboard';
import { MyPredictions, PredictionCard } from '../features/predictions/PredictionCard';
import { ScorecardView } from '../features/scorecard/ScorecardView';
import { InningsSummaries } from '../features/summaries/InningsSummaries';
import { cn } from '../lib/cn';
import { useScorecard } from '../hooks/queries';
import { useLiveMatch } from '../hooks/useLiveMatch';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useMatchId } from './MatchLayout';

const grid = 'grid gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]';

/** React 19 hoists <title> into <head>: every section names itself (WCAG 2.4.2). */
function PageTitle({ children }: { children: string }) {
  return <title>{`${children} · Krikbuzz Live`}</title>;
}

export function LiveView() {
  const matchId = useMatchId();
  // The rail is only part of the layout from lg; below that it is not mounted at all.
  const wide = useMediaQuery('(min-width: 64rem)');
  const feedLoaded = useLiveMatch(matchId).loaded;
  // The open tab lives in the URL so reload and Back keep it.
  const [params, setParams] = useSearchParams();
  // Without a connection the scorecard is the part that works, so the page opens on it. Judged by what is
  // really on screen: navigator.onLine says "online" on Wi-Fi that leads nowhere.
  const onlySaved = Boolean(useScorecard(matchId).data?.savedAt) && !feedLoaded;
  const [first, setFirst] = useState('feed');
  if (onlySaved && first === 'feed') setFirst('scorecard'); // stays, so the tab doesn't jump on reconnect
  const tab = params.get('view') ?? first;
  const alerts = useWicketAlerts(matchId);
  const setTab = (v: string) =>
    setParams(
      (p) => {
        if (v === first) p.delete('view');
        else p.set('view', v);
        return p;
      },
      { replace: true },
    );
  return (
    <div className={grid}>
      <PageTitle>Live match</PageTitle>
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <Card aria-labelledby="details-title">
          <h2 id="details-title" className="sr-only">
            Match details
          </h2>
          <Tabs.Root value={tab} onValueChange={setTab}>
            <div className="flex items-center justify-between gap-2 border-b border-line px-2 sm:px-3">
              <Tabs.List aria-label="Match details" className="flex sm:gap-1">
                {[
                  ['feed', 'Ball by ball'],
                  ['scorecard', 'Scorecard'],
                ].map(([v, label]) => (
                  <Tabs.Trigger
                    key={v}
                    value={v!}
                    className={cn(
                      'relative h-12 px-2 text-sm font-medium whitespace-nowrap text-muted sm:px-3 transition-colors hover:text-ink',
                      'data-[state=active]:text-ink data-[state=active]:after:absolute data-[state=active]:after:inset-x-2 sm:data-[state=active]:after:inset-x-3 data-[state=active]:after:bottom-0 data-[state=active]:after:h-0.5 data-[state=active]:after:rounded-full data-[state=active]:after:bg-accent',
                    )}
                  >
                    {label}
                  </Tabs.Trigger>
                ))}
              </Tabs.List>
              <WicketAlertsButton alerts={alerts} />
            </div>
            <WicketAlertsMessage alerts={alerts} />
            <Tabs.Content value="feed" className="rounded-b-md focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
              <BallFeed matchId={matchId} />
            </Tabs.Content>
            <Tabs.Content value="scorecard" className="rounded-b-md focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
              <ScorecardView matchId={matchId} />
            </Tabs.Content>
          </Tabs.Root>
        </Card>
        {/* Only once the feed has loaded: otherwise it renders under the skeleton and is pushed down (layout shift). */}
        {feedLoaded && <InningsSummaries matchId={matchId} />}
      </div>
      {wide && (
        <aside aria-label="Predictions and chat" className="min-w-0 space-y-4 sm:space-y-6">
          <PredictionCard matchId={matchId} />
          <ChatPanel matchId={matchId} />
        </aside>
      )}
    </div>
  );
}

export function PredictView() {
  const matchId = useMatchId();
  return (
    <div className={grid}>
      <PageTitle>Predict the next over</PageTitle>
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <PredictionCard matchId={matchId} />
        <MyPredictions matchId={matchId} />
      </div>
      <aside aria-label="Top fans" className="min-w-0">
        <Leaderboard matchId={matchId} limit={10} />
      </aside>
    </div>
  );
}

export function LeaderboardView() {
  const matchId = useMatchId();
  return (
    <div className={grid}>
      <PageTitle>Leaderboard</PageTitle>
      <div className="min-w-0">
        <Leaderboard matchId={matchId} />
      </div>
      <aside aria-label="Make a prediction" className="min-w-0">
        <PredictionCard matchId={matchId} />
      </aside>
    </div>
  );
}

export function ChatView() {
  const matchId = useMatchId();
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle>Fan chat</PageTitle>
      <ChatPanel matchId={matchId} />
    </div>
  );
}

export function AskView() {
  const matchId = useMatchId();
  return (
    <div className={grid}>
      <PageTitle>Ask the match</PageTitle>
      <div className="min-w-0">
        <AskPanel matchId={matchId} />
      </div>
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <InningsSummaries matchId={matchId} limit={4} />
      </div>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <PageTitle>Page not found</PageTitle>
      <h1 className="text-2xl font-semibold text-ink">
        Not <span className="font-normal text-muted">found</span>
      </h1>
      <p className="mt-2 text-ink-2">That page doesn't exist.</p>
      <a href="/match/demo" className={buttonClass('primary', 'md', 'mt-6')}>
        Go to the live match
      </a>
    </div>
  );
}
