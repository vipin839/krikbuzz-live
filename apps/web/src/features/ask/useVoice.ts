/**
 * Voice for Ask: the browser's own speech recognition turns the question into text, and its speech synthesis
 * reads the answer. The question then takes the same path as a typed one, so the same checks apply.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

interface RecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

const recognitionClass = (): RecognitionClass | undefined => {
  const w = window as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const problems: Record<string, string> = {
  'not-allowed': "The microphone is blocked for this site. Allow it in your browser's site settings, or type your question.",
  'service-not-allowed': "Your browser doesn't allow voice input here. Type your question instead.",
  'audio-capture': 'No microphone was found. Type your question instead.',
  'no-speech': "Didn't hear anything. Tap the microphone and try again.",
  network: "Your browser's speech service can't be reached. Type your question instead.",
};

/** "9/2" read as a date or a fraction would confuse: say it the way commentators do. */
export function speakable(text: string): string {
  return text.replace(/(\d+)\/(\d+)/g, (_, runs: string, wickets: string) => `${runs} for ${wickets}`);
}

export type VoiceState = 'idle' | 'listening' | 'speaking';

export function useVoice({ onText, onQuestion }: { onText: (t: string) => void; onQuestion: (t: string) => void }) {
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Recognition | null>(null);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const handlers = useRef({ onText, onQuestion });
  useEffect(() => {
    handlers.current = { onText, onQuestion };
  });

  /** Drops whatever is being heard or read, without sending it. */
  const cancel = useCallback(() => {
    const rec = current.current;
    current.current = null;
    rec?.abort();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    setState('idle');
  }, []);

  const stop = useCallback(() => {
    current.current?.stop(); // what was heard so far is still sent
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    setState((s) => (s === 'speaking' ? 'idle' : s));
  }, []);

  const listen = useCallback(() => {
    const Class = recognitionClass();
    if (!Class || current.current) return;
    if ('speechSynthesis' in window) {
      speechSynthesis.cancel(); // or it would hear itself
      // iPhones only speak after a tap has used the voice once; the answer arrives long after this tap.
      speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    }
    const rec = new Class();
    let heard = '';
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.onresult = (e) => {
      heard = Array.from(e.results, (r) => r[0]?.transcript ?? '').join('').trim();
      handlers.current.onText(heard);
    };
    rec.onerror = (e) => {
      if (e.error !== 'aborted') setError(problems[e.error] ?? "Voice input didn't work. Type your question instead.");
    };
    rec.onend = () => {
      if (current.current !== rec) return;
      current.current = null;
      setState('idle');
      if (heard) handlers.current.onQuestion(heard);
    };
    setError(null);
    try {
      rec.start();
      current.current = rec;
      setState('listening');
    } catch {
      setError("Voice input didn't start. Try again, or type your question.");
    }
  }, []);

  const speak = useCallback((text: string) => {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(speakable(text));
    u.lang = 'en-IN';
    utterance.current = u; // Chrome can forget an utterance nobody holds, and then never report its end
    u.onstart = () => setState('speaking');
    u.onend = u.onerror = () => setState((s) => (s === 'speaking' ? 'idle' : s));
    speechSynthesis.speak(u);
  }, []);

  useEffect(
    () => () => {
      const rec = current.current;
      current.current = null; // leaving the page must not send a half-spoken question
      rec?.abort();
      if ('speechSynthesis' in window) speechSynthesis.cancel();
    },
    [],
  );

  return { supported: recognitionClass() !== undefined, state, error, listen, stop, cancel, speak };
}
