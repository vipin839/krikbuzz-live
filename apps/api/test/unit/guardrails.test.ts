import { describe, expect, it } from 'vitest';
import type { Ball } from '@krikbuzz/shared';
import { MemoryRateLimiter } from '../../src/middleware/rate-limit.js';
import { validateCommentary } from '../../src/modules/ai/commentary-check.js';
import { phraseFor } from '../../src/modules/ai/phrasebook.js';
import { moderateByRules } from '../../src/modules/ai/moderation.js';
import { parseJsonObject } from '../../src/modules/ai/provider.js';
import { NOT_AVAILABLE, routeIntent, validateAnswer } from '../../src/modules/ask/ask.service.js';
import type { MatchFacts } from '../../src/modules/ask/facts.js';
import { cleanText } from '../../src/modules/chat/chat.service.js';

describe('moderation rules', () => {
  it.each([
    'fuck off',
    'f u c k you',
    'f.u.c.k',
    'fuuuuck',
    'you b1tch',
    'sh!t team',
    'chutiya bowler',
    'bhenchod kya khel raha',
    'madarchod',
    'I will kill you',
    "i'm gonna find you",
    'kill yourself',
    'buy followers at cheap-site.xyz',
    'visit https://spam.example',
    'I know where you live, watch out',
    'teri maa ki',
    'you are so stupid you should not be allowed to talk',
    'u r a total loser',
    'go back to your country, you people ruin everything',
    'all women fans should shut up and leave',
    'send nudes',
    'you are a useless idiot',
    'you are an idiot!',
    'You are such a stupid idiot!!!',
    'you idiot',
    "you're pathetic",
    'u are a complete and utter moron',
    'you are nothing but a loser',
    'you are the biggest clown here',
    'you are idiooooot',
    'all falcons fans are idiots',
    'shut up idiot',
    'shut up!',
    'nobody here likes you',
    'i hate you',
    'tu gadha hai',
    'tum pagal ho kya',
    'ullu ka pattha',
    'saale kutte',
    'तू चूतिया है',
    'fu\u200bck off',
    'you are a joke',
    'you filthy pig',
    'you are a piece of trash',
    'i will beat you up',
    'ur mom is ugly',
    'cyclones fans are a bunch of losers',
    'you are d u m b',
    'you are st*pid',
    'shut the hell up',
    'idiot',
    'You’re an idiot',
  ])('blocks %s', (t) => {
    expect(moderateByRules(t)?.allowed).toBe(false);
  });

  it.each([
    'What a shot!',
    'that yorker was a killer',
    'the bowlers got destroyed today',
    'worst over of the season lol',
    'he has a niggle in his hamstring',
    'Scunthorpe fans here?',
    'class from Mehta, pure class',
    'kill the chase early please',
    'Mehta is in terrible form, drop him',
    'this bowling attack is garbage today',
    'are you watching this? stupid fielding lol',
    'bc I was busy, what did I miss',
    'Randiv to bowl the next over?',
    'women cricket is growing so fast, love it',
    'is he going back to his home ground next week?',
    'you are right, that was stupid bowling',
    'you are not an idiot, relax',
    'did you see that stupid run out',
    'that six shut up the crowd',
    'are you watching these clowns field lol',
    'you are so lucky to be at the game',
    'you guys are awesome',
    'what a useless over',
    'I hate rain delays, you know',
    'fans are loving this!',
    'yaar kya shot tha',
    'you were right about the pathetic fielding',
    'FOUR!!! come on you beauty',
    'fans are mental about this game',
    'is that a joke umpire',
    'What an idiot shot, but we love it',
    'your bowling plan was stupid',
    'they will beat you',
    'Falcons are useless at chasing',
    'you are killing it Rathore',
    'i m so happy we won',
    '***',
    'a b c d',
  ])('allows %s', (t) => {
    expect(moderateByRules(t)).toBeNull();
  });
});

const ball: Ball = {
  seq: 7, matchId: 'demo', cycle: 1, innings: 1, battingTeam: 'Konkan Cyclones', bowlingTeam: 'Thar Falcons',
  over: 2, ballInOver: 3, deliveryInOver: 3, batter: 'Aarav Mehta', nonStriker: 'Kabir Rao', bowler: 'Ayaan Sheikh',
  batterRuns: 4, extras: 0, extraType: null, runs: 4, isLegal: true, wicket: null,
  score: { runs: 20, wickets: 0, legalBalls: 9, overs: '1.3', runRate: 13.33, target: null },
  commentary: null, commentaryStatus: 'pending', commentarySource: null, timestamp: new Date().toISOString(),
};

describe('commentary guardrails', () => {
  it('accepts a line grounded in the ball', () => {
    expect(validateCommentary('FOUR! Mehta takes Sheikh for 4.', ball)).toBe('FOUR! Mehta takes Sheikh for 4.');
  });
  it('rejects invented numbers (score, records) and other players', () => {
    expect(validateCommentary('Mehta moves to 54 with a four', ball)).toBeNull();
    expect(validateCommentary('Four! Team now 20 for 0', ball)).toBeNull();
    expect(validateCommentary('Four, and Bishnoi applauds from the deep', ball)).toBeNull();
    expect(validateCommentary('line one\nline two', ball)).toBeNull();
    // shot type, length or field position are not in the ball data: inventions
    expect(validateCommentary('Mehta drives it through the covers for four', ball)).toBeNull();
    expect(validateCommentary('Short ball from Sheikh, pulled away', ball)).toBeNull();
  });
  it.each([
    // Real lines from the live link that were false: the batter already had runs, or the bowler "faced" the batter.
    'Mehta off the mark now, taking a single against Sheikh.',
    'Sheikh delivers and Mehta takes a single to get going.',
    'Sheikh delivers a dot ball to the new batter Mehta.',
    'Sheikh begins his spell by keeping Mehta scoreless this delivery.',
    'Sheikh starts the over, Mehta takes a single.',
    'Mehta blocks Sheikh once again, ending the over scoreless.',
    'Another boundary! Mehta takes four off Sheikh.',
    'Two more runs for Mehta following the delivery from Sheikh.',
    'Mehta finally collects a single off the bat.',
    'Mehta remains scoreless against the bowling of Sheikh.',
    'Sheikh is welcomed by Mehta with a single off the bat.',
    'Sheikh bounces back to deny Mehta any runs.',
    'Sheikh keeps the pressure on Mehta with a dot ball.',
    'No runs off the bat as Sheikh faces Mehta.',
    'Mehta concedes a bye off Sheikh.',
    'Sheikh beats Mehta for a dot ball.',
    'Mehta pushes Sheikh away for a single.',
    'Sheikh concedes a single to Mehta to get things moving.',
    'Mehta gets underway with a single off Sheikh.',
    'Sheikh forces Mehta to play and miss.',
    'Sheikh delivers and Mehta safely turns it away for a single.',
    'Mehta takes a quick single off Sheikh.',
    'Sheikh traps Mehta, no runs scored off the bat.',
    'Sheikh bowls to Mehta, picking up one run off the bat.',
    'Sheikh and Mehta manage no runs off this delivery.',
    'Sheikh takes a single off Mehta.',
  ])('rejects what one ball cannot tell: %s', (line) => {
    const any = { ...ball, batterRuns: 1, runs: 1 };
    expect(validateCommentary(line, any)).toBeNull();
  });
  it.each([
    'FOUR! Mehta finds the rope off Sheikh.',
    'Sheikh runs in and Mehta cannot score any runs off the bat.',
    'Mehta rotates the strike with one run facing Sheikh.',
    'SIX! Mehta sends Sheikh all the way over the fence.',
    'Bowled him! Sheikh sends Mehta back to the pavilion.',
    'Sheikh concedes one run to Mehta.',
  ])('keeps honest lines: %s', (line) => {
    expect(validateCommentary(line, { ...ball, batterRuns: 1, runs: 1 })).toBe(line);
  });
  const out = (kind: 'bowled' | 'caught' | 'lbw' | 'run_out', fielder: string | null = null): Ball => ({ ...ball, batterRuns: 0, runs: 0, wicket: { kind, playerOut: 'Aarav Mehta', fielder } });
  const extra = (extraType: 'wide' | 'no_ball'): Ball => ({ ...ball, batterRuns: 0, extras: 1, runs: 1, extraType, isLegal: false });
  it.each([
    ['a batter on 17 is not out for nothing', 'Caught by Pareek off Sheikh, Mehta departs without scoring.', out('caught', 'Om Pareek')],
    ['nor on 40', 'Sheikh traps Mehta lbw for no score.', out('lbw')],
    ['a run out is not the bowler\'s', 'Run out by Pareek, Sheikh claims the wicket of Mehta.', out('run_out', 'Om Pareek')],
    ['a wide is not the batter\'s run', 'A wide delivery from Sheikh gifts Mehta a run.', extra('wide')],
    ['nor the batter\'s fault', 'Sheikh strays, wide called against Mehta.', extra('wide')],
    ['nor is a no-ball', 'Sheikh bowls a no ball and Mehta earns one extra run.', extra('no_ball')],
  ])('rejects a wrong claim: %s', (_why, line, b) => {
    expect(validateCommentary(line, b)).toBeNull();
  });
  it.each([
    ['Bowled him! Sheikh beats Mehta completely to claim the wicket.', out('bowled')],
    ['Mehta is out lbw to Sheikh, his innings comes to an end.', out('lbw')],
    ['LBW! Sheikh traps Mehta in front of the stumps.', out('lbw')],
    ['Pareek catches Mehta, and Sheikh picks up the wicket.', out('caught', 'Om Pareek')],
    ['Sheikh takes the wicket, Mehta has to go.', out('bowled')],
    ['Mehta is run out by Pareek.', out('run_out', 'Om Pareek')],
    ['Sheikh strays, wide called.', extra('wide')],
    ['Sheikh oversteps, one extra for the no ball.', extra('no_ball')],
  ])('keeps an honest line: %s', (line, b) => {
    expect(validateCommentary(line, b)).toBe(line);
  });
  it('template lines are always valid against their own ball', () => {
    for (const k of [0, 1, 2, 3, 4, 6]) {
      const b = { ...ball, batterRuns: k, runs: k };
      expect(validateCommentary(phraseFor(b), b)).not.toBeNull();
    }
    const w = { ...ball, batterRuns: 0, runs: 0, wicket: { kind: 'caught' as const, playerOut: 'Aarav Mehta', fielder: 'Om Pareek' } };
    expect(phraseFor(w)).toMatch(/Pareek/);
    expect(validateCommentary(phraseFor(w), w)).not.toBeNull();
  });
});

const facts: MatchFacts = {
  match: { name: 'A vs B', teams: ['Konkan Cyclones', 'Thar Falcons'], game_number: 1, previous_game_result: null, this_game_result: null },
  current: {
    innings: 1, batting_team: 'Konkan Cyclones', bowling_team: 'Thar Falcons', score: '87/2', runs: 87, wickets: 2, overs: '10.4',
    run_rate: 8.16, target: null, runs_needed: null, balls_remaining: null, required_run_rate: null,
    striker: { name: 'Kabir Rao', runs: 41, balls: 28 }, non_striker: { name: 'Vihaan Desai', runs: 12, balls: 9 },
    bowler: { name: 'Veer Bishnoi', overs: '1.4', runs: 14, wickets: 1 },
  },
  innings: [],
  players: [{ name: 'Kabir Rao', team: 'Konkan Cyclones', batting: '41 off 28 balls (4 fours, 1 sixes), not out', bowling: null }],
  game_top_scorers: [{ name: 'Kabir Rao', team: 'Konkan Cyclones', runs: 41, balls: 28 }],
  game_best_bowlers: [{ name: 'Veer Bishnoi', team: 'Thar Falcons', wickets: 1, runs: 14 }],
  last_completed_over: null,
  current_over: null,
};

describe('ask the match grounding', () => {
  it('routes common questions to deterministic, grounded drafts', () => {
    expect(routeIntent('who is the top scorer?', facts).draft).toBe('Kabir Rao (Konkan Cyclones) is the top scorer with 41 runs off 28 balls.');
    expect(routeIntent('How many wickets have fallen', facts).draft).toMatch(/^2 wickets have fallen/);
    expect(routeIntent('current run rate?', facts).draft).toBe('The current run rate is 8.16.');
    expect(routeIntent("who's on strike", facts).draft).toMatch(/Kabir Rao is on strike with 41 off 28/);
    expect(routeIntent('what is the target', facts).draft).toMatch(/no target yet/);
    expect(routeIntent('who will win?', facts).intent).toBe('prediction');
    expect(routeIntent('what is the weather in Pune', facts).draft).toBeNull();
    expect(routeIntent('How is Rao batting?', facts)).toMatchObject({ intent: 'player', draft: expect.stringContaining('41 off 28') });
  });
  it.each([
    'Who won the toss?',
    'How many sixes has Virat Kohli hit?',
    'how many sixes has virat kohli hit',
    "What is Kohli's score?",
    'did steve smith score a fifty',
    'What is the score of India vs Australia?',
    'what happened in the 3rd over',
    'what was the score after 5 overs?',
    'Which stadium is this?',
    'who is the captain',
    'how old is Rao',
    'who was man of the match',
  ])('refuses what is not in the data: %s', (q) => {
    expect(routeIntent(q, facts)).toEqual({ intent: 'unavailable', draft: null });
  });

  it.each([
    ['How many sixes has Rao hit?', 'player'],
    ['how many runs has kabir rao scored', 'player'],
    ['What is the highest score', 'top_scorer'],
    ['How many sixes have been hit?', 'boundaries'],
    ['how many sixes have they hit', 'boundaries'],
    ['Has anyone hit a six?', null],
    ['What Is The Current Score?', 'score'],
    ['what is the score', 'score'],
    ["What's the score of Konkan Cyclones?", 'innings'],
    ['Thar Falcons score?', 'innings'],
    ['who won the last game', 'result'],
    ['who is bowling', 'bowler'],
    ['Who hit the most sixes?', null],
    ['did anyone score a century?', null],
    ['how many overs left', null],
    ['how many no balls did Cyclones bowl', null],
    ['Can Falcons win?', 'prediction'],
    ['Who has taken the most wickets?', 'best_bowler'],
    ['who got out last?', 'last_wicket'],
    ['How many extras?', 'extras'],
    ['What is the Required Run Rate?', 'required'],
    ['how many overs have been bowled', 'overs'],
  ])('still answers: %s', (q, intent) => {
    expect(routeIntent(q, facts).intent).toBe(intent);
  });

  it('validator rejects numbers and players not present in the facts', () => {
    expect(validateAnswer('Kabir Rao has 41 runs from 28 balls.', facts, 'q')).toBe(true);
    expect(validateAnswer('Kabir Rao has 45 runs.', facts, 'q')).toBe(false);
    expect(validateAnswer('Rudra Meena is the top scorer.', facts, 'q')).toBe(false);
    expect(validateAnswer('Run rate is 8.16 per over in over 10.4', facts, 'q')).toBe(true);
    expect(NOT_AVAILABLE).toMatch(/don't have/);
  });
});

describe('misc', () => {
  it('sliding-window rate limiter allows 5 per 10 s', async () => {
    let t = 0;
    const rl = new MemoryRateLimiter(5, 10_000, () => t);
    const r = [];
    for (let i = 0; i < 6; i++) r.push(await rl.hit('u'));
    expect(r.slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
    expect(r[5]).toBeGreaterThan(0);
    t = 10_001;
    expect(await rl.hit('u')).toBe(0);
    expect(await rl.hit('other')).toBe(0);
  });
  it('parses JSON from fenced model output', () => {
    expect(parseJsonObject('```json\n{"allowed": true}\n```')).toEqual({ allowed: true });
    expect(parseJsonObject('nope')).toBeNull();
  });
  it('cleans chat text', () => {
    expect(cleanText('  hi\u200b\u0007   there \n')).toBe('hi there');
  });
});
