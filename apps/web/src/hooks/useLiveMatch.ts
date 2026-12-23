import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Ball, ChatMessage, ServerMessage } from '@krikbuzz/shared';
import { liveMatch, type LiveState } from '../stores/live-match';
import { keys } from './queries';

/** Subscribe to the live store of a match (connection is shared and ref-counted). */
export function useLiveMatch(matchId: string): LiveState {
  const store = liveMatch(matchId);
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

/** True once the server has said there is no such match. Unlike useLiveMatch, does not re-render on every ball. */
export function useMatchMissing(matchId: string): boolean {
  const store = liveMatch(matchId);
  return useSyncExternalStore(store.subscribe, () => store.getState().notFound);
}

/** Owns the socket for a match and turns server events into cache updates. Mount once per match. */
export function useLiveConnection(matchId: string): void {
  const qc = useQueryClient();
  useEffect(() => {
    const store = liveMatch(matchId);
    const release = store.acquire();
    // Collapse scorecard refreshes: a burst of balls (catch-up) costs one request, not one per ball.
    let scoreTimer: ReturnType<typeof setTimeout> | null = null;
    const refreshScorecard = () => {
      if (scoreTimer) return;
      scoreTimer = setTimeout(() => {
        scoreTimer = null;
        void qc.invalidateQueries({ queryKey: keys.scorecard(matchId) });
      }, 400);
    };
    // After a reconnect, anything that is not a ball may have been missed while offline.
    const offResync = store.onResync(() => {
      for (const key of [keys.match(matchId), keys.chat(matchId), keys.myPredictions(matchId), keys.leaderboard(matchId), keys.summaries(matchId)]) {
        void qc.invalidateQueries({ queryKey: key });
      }
      refreshScorecard();
    });
    const off = store.onEvent((msg: ServerMessage) => {
      switch (msg.type) {
        case 'ball':
        case 'replay_complete':
          refreshScorecard();
          break;
        case 'chat':
          qc.setQueryData<ChatMessage[]>(keys.chat(matchId), (old) =>
            old && !old.some((m) => m.id === msg.message.id) ? [...old, msg.message].slice(-200) : old,
          );
          break;
        case 'leaderboard_updated':
          void qc.invalidateQueries({ queryKey: keys.leaderboard(matchId) });
          break;
        case 'predictions_scored':
          void qc.invalidateQueries({ queryKey: keys.myPredictions(matchId) });
          break;
        case 'innings_completed':
          void qc.invalidateQueries({ queryKey: keys.match(matchId) });
          void qc.invalidateQueries({ queryKey: keys.myPredictions(matchId) });
          break;
        case 'innings_summary':
          void qc.invalidateQueries({ queryKey: keys.summaries(matchId) });
          break;
        default:
          break;
      }
    });
    return () => {
      off();
      offResync();
      if (scoreTimer) clearTimeout(scoreTimer);
      release();
    };
  }, [matchId, qc]);
}

/** Newest ball, plus the deliveries of the over it belongs to. */
export function useCurrentOver(balls: Ball[]): { latest: Ball | null; thisOver: Ball[] } {
  return useMemo(() => {
    const latest = balls.at(-1) ?? null;
    if (!latest) return { latest, thisOver: [] };
    const thisOver: Ball[] = [];
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i]!;
      if (b.cycle !== latest.cycle || b.innings !== latest.innings || b.over !== latest.over) break;
      thisOver.unshift(b);
    }
    return { latest, thisOver };
  }, [balls]);
}
