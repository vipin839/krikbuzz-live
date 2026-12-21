import { useEffect, useRef, useState } from 'react';
import { useLiveMatch } from '../../hooks/useLiveMatch';
import { ballLabel, ballOutcome } from '../../lib/cricket';

/**
 * Screen-reader announcements for live play. Only what matters is announced — wickets, boundaries and
 * the end of each over — so a screen-reader user is not interrupted every 2.5 seconds.
 */
export function LiveAnnouncer({ matchId }: { matchId: string }) {
  const { balls, freshSeq } = useLiveMatch(matchId);
  const [text, setText] = useState('');
  const announced = useRef<number | null>(null);

  useEffect(() => {
    if (freshSeq === null || announced.current === freshSeq) return;
    const b = balls.find((x) => x.seq === freshSeq);
    if (!b) return;
    announced.current = freshSeq;
    const score = `${b.battingTeam} ${b.score.runs} for ${b.score.wickets} after ${b.score.overs} overs`;
    if (b.wicket || b.batterRuns === 4 || b.batterRuns === 6) setText(`${ballLabel(b)}: ${ballOutcome(b)}. ${score}.`);
    else if (b.ballInOver === 6) setText(`End of over ${b.over}. ${score}.`);
  }, [balls, freshSeq]);

  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {text}
    </div>
  );
}
