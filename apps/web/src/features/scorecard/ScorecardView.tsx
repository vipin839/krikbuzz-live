import { RefreshCw, TableProperties } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { InningsScorecard } from '@krikbuzz/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Skeleton, SkeletonGroup } from '../../components/ui/Skeleton';
import { useScorecard } from '../../hooks/queries';
import { errorMessage } from '../../lib/api';
import { messageTime } from '../../lib/cricket';

const th = 'px-2 py-2 text-right text-2xs font-semibold tracking-wide text-muted uppercase first:pl-4 first:text-left last:pr-4 sm:first:pl-5 sm:last:pr-5';
const td = 'tnum px-2 py-2.5 text-right text-ink-2 first:pl-4 first:text-left last:pr-4 sm:first:pl-5 sm:last:pr-5';

export function ScorecardView({ matchId }: { matchId: string }) {
  const q = useScorecard(matchId);
  const inns = q.data?.innings ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  // Follow the live innings unless the fan picked one.
  const latest = inns.at(-1)?.innings;
  useEffect(() => {
    if (selected && !inns.some((i) => String(i.innings) === selected)) setSelected(null);
  }, [inns, selected]);
  const current = inns.find((i) => String(i.innings) === (selected ?? String(latest)));

  if (q.isPending) {
    return (
      <SkeletonGroup label="Loading scorecard" className="space-y-3 p-4 sm:p-5">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-6 w-full" />
        ))}
      </SkeletonGroup>
    );
  }
  if (q.isError && !q.data) {
    return (
      <div className="p-4 sm:p-5">
        <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => void q.refetch()}><RefreshCw aria-hidden className="size-4" />Retry</Button>}>
          Couldn't load the scorecard. {errorMessage(q.error)}
        </Alert>
      </div>
    );
  }
  if (!current) {
    return (
      <EmptyState icon={TableProperties} title="No scorecard yet">
        The scorecard fills in from the first ball of the game.
      </EmptyState>
    );
  }

  return (
    <div className="pb-2">
      {inns.length > 1 && (
        <div className="px-4 pt-3 sm:px-5">
          <SegmentedControl
            size="sm"
            label="Innings"
            value={selected ?? String(latest)}
            onChange={setSelected}
            options={inns.map((i) => ({ value: String(i.innings), label: `${i.battingTeam.split(' ')[0]} · ${i.score.runs}/${i.score.wickets}` }))}
            className="max-w-md"
          />
        </div>
      )}
      {q.data?.savedAt && (
        <p role="status" className="px-4 pt-3 text-sm font-medium text-warning sm:px-5">
          Saved on this device, {messageTime(q.data.savedAt)}. Not live.
        </p>
      )}
      {q.data?.result && <p className="px-4 pt-3 text-sm font-medium text-accent sm:px-5">{q.data.result}</p>}
      <InningsCard inn={current} />
    </div>
  );
}

function InningsCard({ inn }: { inn: InningsScorecard }) {
  return (
    <div className="mt-3 space-y-5">
      <div className="overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="px-4 pb-2 text-left text-sm font-semibold text-ink sm:px-5">
            {inn.battingTeam} <span className="font-normal text-muted">batting · {inn.status === 'completed' ? 'innings complete' : 'in progress'}</span>
          </caption>
          <thead className="border-y border-line bg-subtle/60">
            <tr>
              <th scope="col" className={th}>Batter</th>
              <th scope="col" className={`${th} w-11`}>R</th>
              <th scope="col" className={`${th} w-11`}>B</th>
              <th scope="col" className={`${th} hidden w-11 sm:table-cell`}>4s</th>
              <th scope="col" className={`${th} hidden w-11 sm:table-cell`}>6s</th>
              <th scope="col" className={`${th} hidden w-16 sm:table-cell`}>SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {inn.batting.map((b) => (
              <tr key={b.name}>
                <th scope="row" className={`${td} max-w-0 font-normal`}>
                  <span className="block truncate font-medium text-ink" title={b.name}>
                    {b.name}
                    {b.onStrike && <span className="text-accent" aria-label=", on strike">*</span>}
                  </span>
                  <span className="block truncate text-2xs text-muted" title={b.dismissal ?? undefined}>
                    {b.out ? b.dismissal : 'not out'}
                  </span>
                </th>
                <td className={`${td} font-semibold text-ink`}>{b.runs}</td>
                <td className={td}>{b.balls}</td>
                <td className={`${td} hidden sm:table-cell`}>{b.fours}</td>
                <td className={`${td} hidden sm:table-cell`}>{b.sixes}</td>
                <td className={`${td} hidden sm:table-cell`}>{b.strikeRate.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-line text-sm">
            <tr>
              <th scope="row" className={`${td} font-normal text-ink-2`}>
                Extras <span className="text-2xs text-muted">(wd {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})</span>
              </th>
              <td className={`${td} text-ink`}>{inn.extras.total}</td>
              <td colSpan={4} className="hidden sm:table-cell" />
            </tr>
            <tr>
              <th scope="row" className={`${td} font-semibold text-ink`}>
                Total <span className="font-normal text-muted">({inn.score.overs} ov, RR {inn.score.runRate.toFixed(2)})</span>
              </th>
              <td className={`${td} font-semibold text-ink`}>
                {inn.score.runs}/{inn.score.wickets}
              </td>
              <td colSpan={4} className="hidden sm:table-cell" />
            </tr>
          </tfoot>
        </table>
        {inn.yetToBat.length > 0 && (
          <p className="px-4 pt-2 text-2xs text-muted sm:px-5">
            <span className="font-semibold text-ink-2">Yet to bat: </span>
            {inn.yetToBat.join(', ')}
          </p>
        )}
      </div>

      {inn.fallOfWickets.length > 0 && (
        <div className="px-4 sm:px-5">
          <h3 className="text-2xs font-semibold tracking-wide text-muted uppercase">Fall of wickets</h3>
          <p className="tnum mt-1 text-sm text-ink-2">
            {inn.fallOfWickets.map((f) => `${f.runs}-${f.wicket} (${f.player}, ${f.overs})`).join(' · ')}
          </p>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="px-4 pb-2 text-left text-sm font-semibold text-ink sm:px-5">
            {inn.bowlingTeam} <span className="font-normal text-muted">bowling</span>
          </caption>
          <thead className="border-y border-line bg-subtle/60">
            <tr>
              <th scope="col" className={th}>Bowler</th>
              <th scope="col" className={`${th} w-12`}>O</th>
              <th scope="col" className={`${th} w-11`}>R</th>
              <th scope="col" className={`${th} w-11`}>W</th>
              <th scope="col" className={`${th} hidden w-16 sm:table-cell`}>Econ</th>
              <th scope="col" className={`${th} hidden w-16 sm:table-cell`}>Wd/Nb</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {inn.bowling.map((b) => (
              <tr key={b.name}>
                <th scope="row" className={`${td} max-w-0 font-normal`}>
                  <span className="block truncate font-medium text-ink" title={b.name}>
                    {b.name}
                    {b.current && <span className="ml-1 text-2xs font-normal text-accent">bowling</span>}
                  </span>
                </th>
                <td className={td}>{b.overs}</td>
                <td className={td}>{b.runs}</td>
                <td className={`${td} font-semibold text-ink`}>{b.wickets}</td>
                <td className={`${td} hidden sm:table-cell`}>{b.economy.toFixed(2)}</td>
                <td className={`${td} hidden sm:table-cell`}>
                  {b.wides}/{b.noBalls}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
