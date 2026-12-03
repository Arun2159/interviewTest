import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CaseDataSchema, DecisionSchema, type SampleCase } from '@ocr/shared';
import { z } from 'zod';

const SampleSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  expected: DecisionSchema,
  data: CaseDataSchema,
});

const SAMPLES_DIR = fileURLToPath(new URL('../../data/samples/', import.meta.url));

/** Loads and validates the synthetic sample cases shipped in data/samples. */
export function loadSamples(dir = SAMPLES_DIR): SampleCase[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => SampleSchema.parse(JSON.parse(readFileSync(`${dir}${f}`, 'utf8'))));
}
