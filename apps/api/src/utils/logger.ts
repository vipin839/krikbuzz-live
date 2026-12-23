import { createRequire } from 'node:module';
import pino from 'pino';

export type Logger = pino.Logger;

/** pino-pretty is a development dependency: the production image does not have it. */
function hasPretty(): boolean {
  try {
    createRequire(import.meta.url).resolve('pino-pretty');
    return true;
  } catch {
    return false;
  }
}

export function createLogger(level: string, pretty: boolean): Logger {
  return pino({
    level,
    base: undefined,
    // Never write credentials to logs, even by accident.
    redact: { paths: ['req.headers.authorization', 'password', '*.password', 'token', '*.token', 'apiKey'], censor: '[redacted]' },
    transport: pretty && hasPretty() ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'HH:MM:ss.l' } } : undefined,
  });
}
