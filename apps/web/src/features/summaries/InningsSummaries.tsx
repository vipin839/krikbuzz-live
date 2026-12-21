import { Sparkles } from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { useSummaries } from '../../hooks/queries';

/** G2: AI innings summaries with three highlights. Hidden until one exists. */
export function InningsSummaries({ matchId, limit = 2 }: { matchId: string; limit?: number }) {
  const q = useSummaries(matchId);
  const list = (q.data ?? []).slice(0, limit);
  if (list.length === 0) return null;
  return (
    <Card aria-labelledby="sum-title">
      <CardHeader id="sum-title" title="Innings" muted="summaries" />
      <CardBody className="space-y-4">
        {list.map((s) => (
          <article key={`${s.cycle}-${s.innings}`} className="min-w-0">
            <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
              Game {s.cycle} · {s.battingTeam}
              <span className="inline-flex items-center gap-1 text-2xs font-medium text-muted" title={s.source === 'ai' ? 'Written by AI from stored match data, checked against it' : 'Built automatically from stored match data'}>
                {s.source === 'ai' && <Sparkles aria-hidden className="size-3" />}
                {s.source === 'ai' ? 'AI summary' : 'Auto summary'}
              </span>
            </h3>
            <p className="mt-1 text-sm text-ink-2">{s.summary}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2 marker:text-accent">
              {s.highlights.map((h, i) => (
                <li key={`${i}-${h}`}>{h}</li>
              ))}
            </ul>
          </article>
        ))}
      </CardBody>
    </Card>
  );
}
