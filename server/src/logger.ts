import pino from 'pino';

export type Logger = pino.Logger;

export function createLogger(level: string): Logger {
  return pino({
    level,
    base: { service: 'onboarding-case-reviewer' },
    // Never log case payloads in full: they are personal data in a real system.
    redact: { paths: ['req.headers.authorization', '*.data.customer', '*.data.identity'], remove: true },
  });
}
