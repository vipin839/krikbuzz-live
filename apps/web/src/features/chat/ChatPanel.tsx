import { useMutation } from '@tanstack/react-query';
import { ArrowDown, MessagesSquare, RefreshCw, Send } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { ChatMessage } from '@krikbuzz/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton, SkeletonGroup } from '../../components/ui/Skeleton';
import { useChatHistory, useMatch } from '../../hooks/queries';
import { api, ApiError, errorMessage } from '../../lib/api';
import { messageTime } from '../../lib/cricket';
import { cn } from '../../lib/cn';
import { useAuth } from '../../stores/auth';
import { teamCode } from '../scoreboard/ScoreHero';

const MAX = 280;

const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function ChatPanel({ matchId, className }: { matchId: string; className?: string }) {
  const { user } = useAuth();
  const location = useLocation();
  const history = useChatHistory(matchId);
  const messages = history.data ?? [];
  const matchName = useMatch(matchId).data?.name;
  const listRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [unseen, setUnseen] = useState(0);
  const prevLastId = useRef<string | null>(null);

  // Follow new messages only while the reader is at the bottom; otherwise offer a jump button.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    // Compare the newest message id, not the length: the cache keeps the last 200, so the count stops growing.
    const lastId = messages.at(-1)?.id ?? null;
    if (lastId === prevLastId.current) return;
    const prevIndex = prevLastId.current ? messages.findIndex((m) => m.id === prevLastId.current) : -1;
    const added = prevIndex === -1 ? messages.length : messages.length - 1 - prevIndex;
    prevLastId.current = lastId;
    if (added <= 0) return;
    const mine = messages.at(-1)?.user.id === user?.id;
    if (atBottom || mine) el.scrollTop = el.scrollHeight;
    else setUnseen((n) => n + added);
  }, [messages, atBottom, user?.id]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    // React bails out of identical state, so this only re-renders when "at bottom" actually flips.
    setAtBottom(bottom);
    if (bottom && unseen) setUnseen(0);
  };

  return (
    <Card aria-labelledby="chat-title" className={cn('flex min-h-0 flex-col', className)}>
      <CardHeader id="chat-title" title="Fan" muted="chat" />
      <div className="relative min-h-0 flex-1 border-t border-line">
        {history.isPending ? (
          <SkeletonGroup label="Loading chat" className="space-y-3 p-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-3/4" />
            ))}
          </SkeletonGroup>
        ) : history.isError ? (
          <div className="p-4">
            <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => void history.refetch()}><RefreshCw aria-hidden className="size-4" />Retry</Button>}>
              Couldn't load chat. {errorMessage(history.error)}
            </Alert>
          </div>
        ) : messages.length === 0 ? (
          <EmptyState icon={MessagesSquare} title="No messages yet">
            Be the first to say something about the match.
          </EmptyState>
        ) : (
          // A chat log: screen readers hear new messages; the scroller has its own tab stop (WCAG 2.1.1).
          // The log role sits on the scroller; the <ol> inside keeps its list semantics.
          <div
            ref={listRef}
            onScroll={onScroll}
            role="log"
            aria-label="Chat messages"
            aria-live="polite"
            aria-relevant="additions"
            tabIndex={0}
            className="h-full max-h-[min(60dvh,32rem)] min-h-48 overflow-y-auto overscroll-contain p-4 focus-visible:-outline-offset-2"
          >
            <ol className="space-y-3">
              {messages.map((m, i) => (
                <Fragment key={m.id}>
                  {m.moment && m.moment.cycle !== messages[i - 1]?.moment?.cycle && (
                    <li className="border-b border-line pb-1 text-center text-2xs font-semibold text-ink-2">
                      Game {m.moment.cycle}
                      {matchName && ` · ${matchName}`}
                    </li>
                  )}
                  <Message m={m} mine={m.user.id === user?.id} />
                </Fragment>
              ))}
            </ol>
          </div>
        )}
        {unseen > 0 && (
          <button
            type="button"
            onClick={() => {
              listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: reduceMotion() ? 'auto' : 'smooth' });
              setUnseen(0);
            }}
            className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-ink px-3 py-1.5 text-2xs font-medium text-white shadow-raised"
          >
            <ArrowDown aria-hidden className="size-3.5" />
            {unseen} new message{unseen === 1 ? '' : 's'}
          </button>
        )}
      </div>
      {user ? (
        <Composer matchId={matchId} />
      ) : (
        <p className="border-t border-line px-4 py-3 text-sm text-ink-2">
          <Link to="/login" state={{ from: location.pathname }} className="font-medium text-accent underline-offset-2 hover:underline">
            Sign in
          </Link>{' '}
          to join the chat.
        </p>
      )}
    </Card>
  );
}

function Message({ m, mine }: { m: ChatMessage; mine: boolean }) {
  return (
    <li className={cn('flex min-w-0 flex-col', mine ? 'items-end' : 'items-start')}>
      <p className={cn('mb-0.5 flex max-w-full flex-wrap items-baseline gap-x-2 px-1 text-2xs text-muted', mine && 'justify-end')}>
        <span className="min-w-0 truncate font-medium text-ink-2" title={m.user.name}>
          {mine ? 'You' : m.user.name}
        </span>
        <time dateTime={m.createdAt} className="shrink-0 whitespace-nowrap">
          {messageTime(m.createdAt)}
        </time>
        {m.moment && (
          <span className="tnum shrink-0 whitespace-nowrap" title={`${m.moment.battingTeam} batting, innings ${m.moment.innings}`}>
            {teamCode(m.moment.battingTeam)} {m.moment.runs}/{m.moment.wickets} · {m.moment.overs} ov
          </span>
        )}
      </p>
      <p className={cn('max-w-[85%] rounded-md px-3 py-2 text-[0.9375rem] [overflow-wrap:anywhere] whitespace-pre-wrap', mine ? 'rounded-br-sm bg-ink text-white' : 'rounded-bl-sm bg-subtle text-ink')}>{m.text}</p>
    </li>
  );
}

function Composer({ matchId }: { matchId: string }) {
  const [text, setText] = useState('');
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const send = useMutation({
    mutationFn: (t: string) => api<{ message: ChatMessage }>(`/matches/${encodeURIComponent(matchId)}/chat`, { method: 'POST', body: { text: t } }),
    // Clear only what was sent: anything typed while the request was in flight is kept.
    onSuccess: (_data, sent) => setText((t) => (t.trim() === sent ? '' : t)),
    onError: (err) => {
      if (err instanceof ApiError && err.status === 429) setWaitUntil(Date.now() + (err.retryAfterMs ?? 10_000));
    },
  });

  const reset = send.reset;
  useEffect(() => {
    if (!waitUntil) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= waitUntil) {
        setWaitUntil(null);
        reset();
      }
    }, 250);
    return () => clearInterval(t);
  }, [waitUntil, reset]); // depend on the stable reset fn, not the per-render mutation object

  const wait = waitUntil ? Math.max(0, Math.ceil((waitUntil - now) / 1000)) : 0;
  const err = send.error instanceof ApiError ? send.error : null;
  const trimmed = text.trim();

  return (
    <form
      className="space-y-2 border-t border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        // One send at a time: a second Enter while the first is in flight must not post twice.
        if (trimmed && !wait && !send.isPending) send.mutate(trimmed);
      }}
    >
      {send.isError && (
        <Alert tone={err?.status === 422 || err?.status === 429 ? 'warning' : 'danger'}>
          {err?.status === 422
            ? `Not sent — ${err.message.toLowerCase()}. Keep it friendly.`
            : err?.status === 429
              ? `You're sending messages too fast. Try again in ${wait}s.`
              : errorMessage(send.error)}
        </Alert>
      )}
      <div className="flex items-end gap-2">
        <label htmlFor={`chat-${matchId}`} className="sr-only">
          Message
        </label>
        <textarea
          id={`chat-${matchId}`}
          rows={1}
          value={text}
          maxLength={MAX}
          onChange={(e) => {
            setText(e.target.value);
            if (send.isError && !wait) send.reset();
          }}
          onKeyDown={(e) => {
            // Enter that confirms an input-method candidate (Hindi, Japanese…) must not send.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Say something about the match…"
          aria-describedby={`chat-${matchId}-count`}
          className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-sm border border-line-input bg-surface px-3 py-2.5 text-[0.9375rem] text-ink placeholder:text-muted focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25 focus-visible:outline-none"
        />
        <Button type="submit" aria-label="Send message" disabled={!trimmed || wait > 0} loading={send.isPending} className="w-11 px-0">
          {!send.isPending && <Send aria-hidden className="size-4" />}
        </Button>
      </div>
      <p id={`chat-${matchId}-count`} className={cn('tnum text-right text-2xs', text.length > MAX - 20 ? 'text-warning' : 'text-muted')}>
        {text.length}/{MAX}
      </p>
    </form>
  );
}
