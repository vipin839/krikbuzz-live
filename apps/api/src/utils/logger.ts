import pino from 'pino';

export type Logger = pino.Logger;

export function createLogger(level: string, pretty: boolean): Logger {
  return pino({
    level,
    base: undefined,
    // Never write credentials to logs, even by accident.
    redact: { paths: ['req.headers.authorization', 'password', '*.password', 'token', '*.token', 'apiKey'], censor: '[redacted]' },
    transport: pretty ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'HH:MM:ss.l' } } : undefined,
  });
}
