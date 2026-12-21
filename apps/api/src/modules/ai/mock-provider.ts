/**
 * Deterministic provider for automated tests (AI_PROVIDER=mock, refused in production).
 * It behaves like a well-behaved model, plus trigger words to exercise failure paths:
 *   "MOCK_FAIL"   -> throws (provider outage)
 *   "INVENT"      -> answers with a fabricated number (must be caught by validation)
 *   "MOCK_TOXIC"  -> moderation verdict: blocked harassment
 */
import type { CompletionRequest, LlmProvider } from './provider.js';

export class MockProvider implements LlmProvider {
  readonly name = 'mock';
  calls: CompletionRequest[] = [];

  async complete(req: CompletionRequest): Promise<string> {
    this.calls.push(req);
    if (req.user.includes('MOCK_FAIL')) throw new Error('mock provider failure');
    const task = /\[task:(\w+)\]/.exec(req.system)?.[1];
    switch (task) {
      case 'moderation':
        return req.user.includes('MOCK_TOXIC')
          ? '{"allowed": false, "category": "harassment", "confidence": 0.95}'
          : '{"allowed": true, "category": "none", "confidence": 0.9}';
      case 'commentary': {
        const balls = JSON.parse(req.user) as { id: number; batter: string; bowler: string }[];
        return JSON.stringify({ lines: balls.map((b) => ({ id: b.id, line: `${b.bowler} runs in to ${b.batter}.` })) });
      }
      case 'ask': {
        if (req.user.includes('INVENT')) return 'The top scorer has 9999 runs.';
        const draft = /DRAFT: (.*)$/s.exec(req.user)?.[1]?.trim();
        return draft && draft !== '(none)' ? draft : "I don't have that information in this match's data.";
      }
      case 'summary':
        return '{"summary": "not valid", "highlights": ["only one"]}';
      default:
        return 'ok';
    }
  }
}
