import { useQuery } from '@tanstack/react-query';
import type { ChatMessage, InningsSummary, LeaderboardEntry, MatchSummary, Prediction, PredictionWindow, Scorecard } from '@krikbuzz/shared';
import { api } from '../lib/api';
import { withSavedCopy, type Saved } from '../lib/offline';
import { useAuth } from '../stores/auth';

export const keys = {
  match: (id: string) => ['match', id] as const,
  scorecard: (id: string) => ['scorecard', id] as const,
  leaderboard: (id: string) => ['leaderboard', id] as const,
  myPredictions: (id: string) => ['predictions', 'me', id] as const,
  chat: (id: string) => ['chat', id] as const,
  summaries: (id: string) => ['summaries', id] as const,
  aiStatus: ['ai-status'] as const,
};

const enc = encodeURIComponent;

/** These two work offline: they fall back to the copy on this device. */
const SAVED_RETRY_MS = 10_000;
const worksOffline = {
  refetchOnReconnect: 'always',
  // While showing a saved copy, keep looking for the server.
  refetchInterval: (q: { state: { data?: unknown } }) => ((q.state.data as Saved<object> | undefined)?.savedAt ? SAVED_RETRY_MS : false),
} as const;

export function useMatch(id: string) {
  return useQuery({
    queryKey: keys.match(id),
    queryFn: ({ signal }) => withSavedCopy(`match.${id}`, () => api<{ match: MatchSummary }>(`/matches/${enc(id)}`, { signal }).then((r) => r.match)),
    staleTime: 60_000,
    ...worksOffline,
  });
}

export function useScorecard(id: string) {
  return useQuery({
    queryKey: keys.scorecard(id),
    queryFn: ({ signal }) => 
      withSavedCopy(`scorecard.${id}`, () => api<{ scorecard: Scorecard }>(`/matches/${enc(id)}/scorecard`, { signal }).then((r) => r.scorecard)),
    staleTime: 1_000,
    placeholderData: (prev) => prev,
    ...worksOffline,
  });
}

export function useLeaderboard(id: string) {
  const { token } = useAuth();
  return useQuery({
    queryKey: [...keys.leaderboard(id), token ?? 'anon'],
    queryFn: ({ signal }) => api<{ leaderboard: LeaderboardEntry[]; me: LeaderboardEntry | null }>(`/matches/${enc(id)}/leaderboard`, { signal }),
    staleTime: 30_000,
  });
}

export function useMyPredictions(id: string) {
  const { token } = useAuth();
  return useQuery({
    queryKey: [...keys.myPredictions(id), token],
    queryFn: ({ signal }) => api<{ predictions: Prediction[]; window: PredictionWindow | null }>(`/matches/${enc(id)}/predictions/me`, { signal }),
    enabled: Boolean(token),
    staleTime: 30_000,
  });
}

export function useChatHistory(id: string) {
  return useQuery({
    queryKey: keys.chat(id),
    queryFn: ({ signal }) => api<{ messages: ChatMessage[] }>(`/matches/${enc(id)}/chat`, { signal }).then((r) => r.messages),
    staleTime: Infinity, // live messages are appended from the socket
  });
}

export function useSummaries(id: string) {
  return useQuery({
    queryKey: keys.summaries(id),
    queryFn: ({ signal }) => api<{ summaries: InningsSummary[] }>(`/matches/${enc(id)}/summaries`, { signal }).then((r) => r.summaries),
    staleTime: 60_000,
  });
}

export interface AiStatus {
  provider: string;
  state: 'disabled' | 'ok' | 'degraded' | 'unavailable';
}

export function useAiStatus() {
  return useQuery({
    queryKey: keys.aiStatus,
    queryFn: ({ signal }) => api<AiStatus>('/ai/status', { signal }),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
}
