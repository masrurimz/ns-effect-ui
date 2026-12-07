export type Metric = 'M1' | 'M2' | 'M2v' | 'M3' | 'M5';
export type BenchResult = { metric: Metric; value: number; unit: 'ms' | 'MB'; run: number };

const units: Record<Metric, 'ms' | 'MB'> = { M1: 'ms', M2: 'ms', M2v: 'ms', M3: 'ms', M5: 'MB' };

export function parseLogcat(text: string): BenchResult[] {
  const results: BenchResult[] = [];
  for (const line of text.split(/\r?\n/)) {
    const marker = line.indexOf('BENCH_RESULT ');
    if (marker < 0) continue;
    const jsonStart = line.indexOf('{', marker);
    const jsonEnd = line.lastIndexOf('}');
    if (jsonStart < 0 || jsonEnd < jsonStart) continue;
    try {
      const value: unknown = JSON.parse(line.slice(jsonStart, jsonEnd + 1));
      if (typeof value !== 'object' || value === null) continue;
      const result = value as Record<string, unknown>;
      if (typeof result.metric !== 'string' || !Object.hasOwn(units, result.metric)) continue;
      const metric = result.metric as Metric;
      if (result.unit !== units[metric] || typeof result.value !== 'number' || !Number.isFinite(result.value) || result.value < 0 || !Number.isInteger(result.run) || (result.run as number) < 1) continue;
      results.push({ metric, value: result.value, unit: units[metric], run: result.run as number });
    } catch {
      continue;
    }
  }
  return results;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) throw new Error('Cannot calculate a median without samples');
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function parseStartTime(text: string): number {
  const match = /^TotalTime:\s*(\d+)\s*$/m.exec(text);
  if (!match) throw new Error('am start did not report TotalTime');
  return Number(match[1]);
}

export function parsePssMb(text: string): number {
  const match = /^\s*TOTAL PSS:\s*(\d+)\b/m.exec(text) ?? /^\s*TOTAL\s+(\d+)\s+/m.exec(text);
  if (!match) throw new Error('dumpsys meminfo did not report total PSS');
  return Number(match[1]) / 1024;
}

export function summarize(results: readonly BenchResult[]): Partial<Record<Metric, { median: number; unit: 'ms' | 'MB'; samples: BenchResult[] }>> {
  const summary: Partial<Record<Metric, { median: number; unit: 'ms' | 'MB'; samples: BenchResult[] }>> = {};
  for (const metric of Object.keys(units) as Metric[]) {
    const samples = results.filter((result) => result.metric === metric);
    if (samples.length) summary[metric] = { median: median(samples.map((sample) => sample.value)), unit: units[metric], samples };
  }
  return summary;
}
