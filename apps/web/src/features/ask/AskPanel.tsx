import { useMutation } from '@tanstack/react-query';
import { Database, Mic, RefreshCw, Sparkles, Square } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Skeleton } from '../../components/ui/Skeleton';
import { VisuallyHidden } from '../../components/ui/VisuallyHidden';
import { useAiStatus } from '../../hooks/queries';
import { useLiveMatch } from '../../hooks/useLiveMatch';
import { api, errorMessage } from '../../lib/api';
import { useVoice } from './useVoice';

interface Answer {
  answer: string;
  source: 'ai' | 'rules';
  asOfSeq: number;
}
interface Turn extends Partial<Answer> {
  id: number;
  question: string;
  error?: string;
}

const SUGGESTED = ['Who is the top scorer?', 'How many wickets have fallen?', "What's the run rate?", 'What happened in the last over?', "Who's on strike?", 'How many runs are needed?'];

const MAX_QUESTION = 300; // the server's limit
const voiceLabels = { idle: 'Ask by voice', listening: 'Stop listening', speaking: 'Stop reading the answer' } as const;

/** Conversation per match, kept for the session so switching sections does not lose it. */
const conversations = new Map<string, Turn[]>();
const listeners = new Set<() => void>();
const EMPTY: Turn[] = [];
function setTurns(matchId: string, update: (t: Turn[]) => Turn[]) {
  conversations.set(matchId, update(conversations.get(matchId) ?? EMPTY).slice(-20));
  listeners.forEach((l) => l());
}
function useTurns(matchId: string): Turn[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => conversations.get(matchId) ?? EMPTY,
  );
}

const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function AskPanel({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const turns = useTurns(matchId);
  const ai = useAiStatus();
  const live = useLiveMatch(matchId);
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLLIElement>(null);
  // These callbacks sit on the mutation itself, so an answer still lands if the fan opens another section meanwhile.
  const ask = useMutation({
    mutationFn: (q: { id: number; text: string }) => api<Answer>(`/matches/${encodeURIComponent(matchId)}/ask`, { method: 'POST', body: { question: q.text } }),
    onSuccess: (a, { id }) => setTurns(matchId, (t) => t.map((x) => (x.id === id ? { ...x, ...a } : x))),
    onError: (err, { id }) => setTurns(matchId, (t) => t.map((x) => (x.id === id ? { ...x, error: errorMessage(err) } : x))),
  });

  // Block body on purpose: scrollIntoView returns a Promise in current Chromium, and an effect must
  // return nothing or a cleanup function.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
  }, [turns]);

  // A question asked by voice is also answered by voice.
  const submit = (q: string, byVoice = false) => {
    const text = q.trim();
    if (text.length < 2 || ask.isPending) return;
    if (!byVoice) voice.cancel(); // or the half-heard question would be sent as well
    const id = Date.now();
    setTurns(matchId, (t) => [...t, { id, question: text }]);
    setQuestion('');
    ask.mutate({ id, text }, { onSuccess: (a) => byVoice && voice.speak(a.answer) });
  };

  const voice = useVoice({ onText: (t) => setQuestion(t.slice(0, MAX_QUESTION)), onQuestion: (t) => submit(t.slice(0, MAX_QUESTION), true) });

  const voiceBusy = ask.isPending && voice.state === 'idle';

  const retry = (turn: Turn) => {
    setTurns(matchId, (t) => t.filter((x) => x.id !== turn.id));
    submit(turn.question);
  };

  const oversAt = (seq: number) => live.balls.find((b) => b.seq === seq)?.score.overs;
  const aiOff = ai.data && (ai.data.state === 'disabled' || ai.data.state === 'unavailable');

  return (
    <Card aria-labelledby="ask-title">
      <CardHeader id="ask-title" title="Ask" muted="the match" />
      <CardBody className="space-y-4">
        <p className="flex items-start gap-2 text-sm text-ink-2">
          <Database aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />
          Answers come only from this match's stored ball-by-ball data. If the data can't answer, it says so — it never guesses a number.
        </p>
        {aiOff && <Alert tone="info">The AI model is offline right now, so answers are built directly from the match data.</Alert>}

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit(question);
            inputRef.current?.focus();
          }}
        >
          <label htmlFor="ask-input" className="sr-only">
            Your question about the match
          </label>
          <input
            ref={inputRef}
            id="ask-input"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={MAX_QUESTION}
            placeholder={voice.state === 'listening' ? 'Listening…' : 'e.g. Who has taken the most wickets?'}
            className="h-11 min-w-0 flex-1 rounded-full border border-line-input bg-surface px-4 text-[0.9375rem] text-ink placeholder:text-muted focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25 focus-visible:outline-none"
          />
          {voice.supported && (
            <Button
              variant="secondary"
              // Not `disabled`: that would drop keyboard focus from the button just used.
              aria-disabled={voiceBusy || undefined}
              aria-label={voiceLabels[voice.state]}
              title={voiceLabels[voice.state]}
              onClick={voiceBusy ? undefined : voice.state === 'idle' ? voice.listen : voice.stop}
            >
              {voice.state === 'idle' ? <Mic aria-hidden className="size-5" /> : <Square aria-hidden className="size-4 fill-current text-danger" />}
            </Button>
          )}
          <Button type="submit" disabled={question.trim().length < 2} loading={ask.isPending}>
            Ask
          </Button>
        </form>
        <VisuallyHidden role="status">{voice.state === 'listening' ? 'Listening' : ''}</VisuallyHidden>
        {voice.error && <Alert tone="warning">{voice.error}</Alert>}

        {turns.length === 0 && (
          <div>
            <h3 className="mb-2 text-2xs font-semibold tracking-wide text-muted uppercase">Try asking</h3>
            <ul className="flex flex-wrap gap-2">
              {SUGGESTED.map((s) => (
                <li key={s}>
                  <button type="button" onClick={() => submit(s)} className="min-h-10 rounded-full border border-line-input bg-surface px-3.5 text-sm text-ink-2 transition-colors hover:border-accent hover:text-ink">
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Always rendered, so the very first answer is announced too. */}
        <ol aria-label="Questions and answers" aria-live="polite" aria-busy={ask.isPending || undefined} className="space-y-4 empty:hidden">
          {turns.map((t) => (
            <li key={t.id} className="space-y-2">
              <p className="ml-auto w-fit max-w-[85%] rounded-md rounded-br-sm bg-ink px-3 py-2 text-[0.9375rem] text-white [overflow-wrap:anywhere]">{t.question}</p>
              {t.answer ? (
                <div className="max-w-[92%] rounded-md rounded-bl-sm bg-subtle px-3 py-2.5">
                  <p className="text-[0.9375rem] text-ink [overflow-wrap:anywhere]">{t.answer}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-1 text-2xs text-ink-2">
                    {t.source === 'ai' ? <Sparkles aria-hidden className="size-3" /> : <Database aria-hidden className="size-3" />}
                    {t.source === 'ai' ? 'From match data · worded by AI, numbers checked' : 'From match data'}
                    {t.asOfSeq !== undefined && oversAt(t.asOfSeq) && ` · as of over ${oversAt(t.asOfSeq)}`}
                  </p>
                </div>
              ) : t.error ? (
                <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => retry(t)}><RefreshCw aria-hidden className="size-4" />Try again</Button>}>
                  {t.error}
                </Alert>
              ) : (
                <div className="max-w-[70%] space-y-1.5 rounded-md bg-subtle p-3">
                  <VisuallyHidden>Finding the answer…</VisuallyHidden>
                  <Skeleton className="h-3 w-full bg-line" />
                  <Skeleton className="h-3 w-2/3 bg-line" />
                </div>
              )}
            </li>
          ))}
          {turns.length > 0 && <li ref={endRef} aria-hidden className="h-0" />}
        </ol>

        {turns.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            {SUGGESTED.slice(0, 3).map((s) => (
              <button key={s} type="button" onClick={() => submit(s)} className="min-h-10 rounded-full border border-line-input bg-surface px-3.5 text-sm text-ink-2 transition-colors hover:border-accent hover:text-ink">
                {s}
              </button>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
