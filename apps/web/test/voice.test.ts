import { expect, it } from 'vitest';
import { speakable } from '../src/features/ask/useVoice';

it('reads a score the way commentators do', () => {
  expect(speakable('Mumbai are 142/3 after 15.2 overs, chasing 180/7.')).toBe('Mumbai are 142 for 3 after 15.2 overs, chasing 180 for 7.');
});
