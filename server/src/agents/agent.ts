import type { AgentName } from '@ocr/shared';
import type { ZodType, ZodTypeDef } from 'zod';
import type { LlmProvider } from '../llm/provider.js';

export interface AgentContext {
  /** Clock injected so agent logic is deterministic under test. */
  now: Date;
  llm: LlmProvider;
  signal: AbortSignal;
}

/**
 * An agent is a unit with one responsibility, a typed input and a typed output.
 * The supervisor validates both sides of every hand-off against these schemas.
 */
export interface Agent<I, O> {
  readonly name: AgentName;
  readonly goal: string;
  readonly inputSchema: ZodType<I, ZodTypeDef, unknown>;
  readonly outputSchema: ZodType<O, ZodTypeDef, unknown>;
  run(input: I, ctx: AgentContext): Promise<O>;
}

export const normaliseName = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean).sort().join(' ');

export const daysBetween = (from: string, to: Date) =>
  Math.floor((to.getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000);
