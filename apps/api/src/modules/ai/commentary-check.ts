/**
 * Checks a commentary line written by AI against its ball.
 *
 * The model sees one ball: the names, the runs, the extras and the wicket. A line that says anything else is an
 * invention, however good it sounds: the live link once showed "off the mark" for a batter on 29. Such a line is
 * rejected and the ball gets its line from the library (phrasebook.ts) instead.
 */
import type { Ball } from '@krikbuzz/shared';
import { ALL_PLAYERS } from '../../simulator/teams.js';

const MAX_LENGTH = 200;

/** Matches any of these comma-separated words or phrases, as whole words, in any case. */
function anyOf(...lists: string[]): RegExp {
  const phrases = lists.flatMap((list) => list.split(',').map((phrase) => phrase.trim()));
  return new RegExp(`\\b(?:${phrases.join('|')})\\b`, 'i');
}

/** The shot, the kind of delivery and where the ball went. */
const SHOT_AND_FIELD = anyOf(
  'cover, covers, midwicket, mid-wicket, midon, mid-on, midoff, mid-off, point, square, fine leg, third man, longon, long-on',
  'longoff, long-off, slip, slips, gully, straight, outside off, leg side, off side, over the bowler, keeper\'s',
  'drive, drives, driven, pull, pulls, pulled, cut, cuts, sweep, sweeps, swept, flick, flicks, flicked, edge, edges, edged, lofted',
  'yorker, bouncer, length, full toss, half-volley, short ball, short one, short of, pace, spin, turn',
);

/** How the ball was played, run or bowled. */
const MANNER = anyOf(
  'push, pushes, pushed, pushing, punch, punches, punched, punching, nudge, nudges, nudged, nudging, clip, clips, clipped, clipping',
  'block, blocks, blocked, blocking, defend, defends, defended, defending, defensive, defensively, works, worked, swing, swings',
  'beat, beats, beaten, beating, miss, misses, missed, missing, gets past, turns, turned, turning, stroke, plays it, placement',
  'scamper, scampers, scampered, scampering, scramble, scrambles, scrambled, scrambling, pinch, pinches, pinched, pinching, well-run',
  'quick, quickly, brisk, briskly, smart, smartly, with ease, easily, safely, comfortable, comfortably, cleanly, perfectly',
  'accurate, accurately, hit the mark, hits the mark, find the mark, finds the mark',
  'fires in, fires it in, steams in, steams it in, streams in, streams it in',
);

/** What happened before this ball, or comes after it. */
const OTHER_BALLS = anyOf(
  'off the mark, going, underway, up and running, things moving, account moving, scoreboard moving, scoreboard ticking',
  'start, starts, started, starting, begin, begins, beginning, began, begun, opens, opened, opening',
  'another, again, more, yet, still, finally, at last, first, second, third, following, instantly, immediately',
  'remain, remains, remained, remaining, stays, stayed, staying, continues, continued, continuing, survives, survived, surviving',
  'the over, this over, that over, his over, an over, new over, last over, spell, sequence, maiden',
  'new, incoming, welcomes, welcomed, welcoming, greets, greeted, greeting, pressure, momentum, partnership',
  'milestone, hattrick, hat-trick, half-century, century, fifty, duck, consecutive, successive, in a row, back to back, back-to-back',
  'bounce back, bounces back, bouncing back, fight back, fights back, fighting back, hit back, hits back, come back, comes back, storms back',
);

/** Being bowled or stumped does prove that the batter was beaten. */
const BEATEN = /\b(?:beats|beaten|misses|missed|gets past)\b/gi;
/** No run off this ball does not mean out for nothing: the batter may have 40. */
const OUT_FOR_NOTHING = anyOf(
  'without scoring, without a run, without troubling, for no score, for nothing, for zero, for 0, scoreless, no run scored, no runs scored',
);
const LBW_ONLY = anyOf('trap, traps, trapped, trapping');
const WICKET_ONLY = anyOf('innings');

/** The line, tidied up, or null when it says something this ball cannot tell. */
export function validateCommentary(line: string, ball: Ball): string | null {
  if (line.trim().includes('\n')) return null;
  const text = line.trim().replace(/\s+/g, ' ').replace(/^["'“]|["'”]$/g, '').trim();
  if (!text || text.length > MAX_LENGTH) return null;
  const isWrong =
    SHOT_AND_FIELD.test(text) ||
    OTHER_BALLS.test(text) ||
    describesManner(text, ball) ||
    contradictsOutcome(text, ball) ||
    mixesUpPlayers(text, ball) ||
    hasUnknownNumber(text, ball) ||
    namesAnotherPlayer(text, ball);
  return isWrong ? null : text;
}

function describesManner(text: string, { wicket }: Ball): boolean {
  const wasBeaten = wicket?.kind === 'bowled' || wicket?.kind === 'stumped';
  return MANNER.test(wasBeaten ? text.replace(BEATEN, '') : text);
}

function contradictsOutcome(text: string, { wicket }: Ball): boolean {
  if (wicket && OUT_FOR_NOTHING.test(text)) return true;
  if (!wicket && WICKET_ONLY.test(text)) return true;
  return wicket?.kind !== 'lbw' && LBW_ONLY.test(text);
}

/** Runs, extras or a wicket given to the wrong player, such as "Iyer faces Chauhan" when Iyer bowls. */
function mixesUpPlayers(text: string, ball: Ball): boolean {
  const batter = nameOf(ball.batter, ball.bowler);
  const bowler = nameOf(ball.bowler, ball.batter);
  const runs = '(a |an )?(single|couple|run|one|two|three|four|six)\\b(?! wickets?)';
  const wrong = [
    `(face|faces|faced|facing) ${batter}`,
    `${bowler} (faces|scores|plays|rotates)`,
    `${bowler} (collects|picks up|takes) ${runs}`,
    `${batter} (bowls|delivers|concedes|restricts|yields)`,
    `(bowls|delivers|runs in) to ${batter}, (picking up|taking|collecting|scoring)`,
    `(${batter} and ${bowler}|${bowler} and ${batter}) (manage|score|collect|take|pick up)`,
  ];
  // A wide or a no-ball is the bowler's fault and the team's run, never the batter's.
  if (ball.extraType === 'wide' || ball.extraType === 'no_ball') {
    wrong.push(`(given|called|signaled|signalled) against ${batter}`, `(grant|grants|gift|gifts|gifting|give|gives) ${batter}`);
    if (ball.batterRuns === 0) wrong.push(`${batter} (earns|scores|collects|gets|takes|picks up)`);
  }
  // A run out belongs to the fielder.
  if (ball.wicket?.kind === 'run_out' && ball.wicket.fielder !== ball.bowler) {
    wrong.push(`${bowler} (claims|gets|takes|removes|strikes|dismisses|has)`);
  }
  return wrong.some((pattern) => new RegExp(`\\b${pattern}\\b`).test(text));
}

/** A pattern for the full name or any part of it that the other player does not share. */
function nameOf(player: string, other: string): string {
  const ownParts = player.split(' ').filter((part) => !other.split(' ').includes(part));
  return `(${[player, ...ownParts].join('|')})`;
}

function hasUnknownNumber(text: string, ball: Ball): boolean {
  const oversDone = ball.over - 1;
  const known = [ball.batterRuns, ball.extras, ball.runs, ball.over, ball.ballInOver, oversDone, `${oversDone}.${ball.ballInOver}`].map(String);
  const numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
  return numbers.some((n) => !known.includes(n));
}

function namesAnotherPlayer(text: string, ball: Ball): boolean {
  const present = [ball.batter, ball.bowler, ball.nonStriker, ball.wicket?.fielder].join(' ').split(' ');
  const absentParts = [...ALL_PLAYERS].flatMap((player) => player.split(' ')).filter((part) => !present.includes(part));
  return absentParts.some((part) => new RegExp(`\\b${part}\\b`).test(text));
}
