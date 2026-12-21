import { useMutation } from '@tanstack/react-query';
import { Database, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Skeleton, SkeletonGroup } from '../../components/ui/Skeleton';
import { useAiStatus } from '../../hooks/queries';
import { api, errorMessage } from '../../lib/api';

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

export function AskPanel({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const ai = useAiStatus();
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLLIElement>(null);
  const ask = useMutation({
    mutationFn: (q: string) => api<Answer>(`/matches/${encodeURIComponent(matchId)}/ask`, { method: 'POST', body: { question: q } }),
  });

  // Block body on purpose: scrollIntoView returns a Promise in current Chromium, and an effect must
  // return nothing or a cleanup function.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [turns.length]);

  const submit = (q: string) => {
    const text = q.trim();
    if (text.length < 2 || ask.isPending) return;
    const id = Date.now();
    setTurns((t) => [...t, { id, question: text }].slice(-20));
    setQuestion('');
    ask.mutate(text, {
      onSuccess: (a) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...a } : x))),
      onError: (err) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, error: errorMessage(err) } : x))),
    });
  };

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

        {turns.length === 0 ? (
          <div>
            <h3 className="mb-2 text-2xs font-semibold tracking-wide text-muted uppercase">Try asking</h3>
            <ul className="flex flex-wrap gap-2">
              {SUGGESTED.map((s) => (
                <li key={s}>
                  <button type="button" onClick={() => submit(s)} className="min-h-9 rounded-full border border-line-strong bg-surface px-3 text-sm text-ink-2 transition-colors hover:border-accent hover:text-ink">
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol aria-label="Questions and answers" aria-live="polite" className="max-h-[28rem] space-y-4 overflow-y-auto overscroll-contain">
            {turns.map((t) => (
              <li key={t.id} className="space-y-2">
                <p className="ml-auto w-fit max-w-[85%] rounded-md rounded-br-sm bg-ink px-3 py-2 text-[0.9375rem] text-white [overflow-wrap:anywhere]">{t.question}</p>
                {t.answer ? (
                  <div className="max-w-[92%] rounded-md rounded-bl-sm bg-subtle px-3 py-2.5">
                    <p className="text-[0.9375rem] text-ink [overflow-wrap:anywhere]">{t.answer}</p>
                    <p className="mt-1.5 flex items-center gap-1 text-2xs text-muted">
                      {t.source === 'ai' ? <Sparkles aria-hidden className="size-3" /> : <Database aria-hidden className="size-3" />}
                      {t.source === 'ai' ? 'From match data · worded by AI, numbers checked' : 'From match data'} · as of ball {t.asOfSeq}
                    </p>
                  </div>
                ) : t.error ? (
                  <Alert tone="danger">{t.error}</Alert>
                ) : (
                  <SkeletonGroup label="Finding the answer" className="max-w-[70%] space-y-1.5 rounded-md bg-subtle p-3">
                    <Skeleton className="h-3 w-full bg-line" />
                    <Skeleton className="h-3 w-2/3 bg-line" />
                  </SkeletonGroup>
                )}
              </li>
            ))}
            <li ref={endRef} aria-hidden className="h-0" />
          </ol>
        )}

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
            maxLength={300}
            placeholder="e.g. Who has taken the most wickets?"
            className="h-11 min-w-0 flex-1 rounded-full border border-line-strong bg-surface px-4 text-[0.9375rem] text-ink placeholder:text-muted focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25 focus-visible:outline-none"
          />
          <Button type="submit" disabled={question.trim().length < 2} loading={ask.isPending}>
            Ask
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
