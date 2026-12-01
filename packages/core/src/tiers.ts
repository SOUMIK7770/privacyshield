import { nowMs } from './runtime.js';
import type { DeviceEnv, TierDecision } from './types.js';

/**
 * Runs a ~50 ms CPU micro-benchmark (regex + arithmetic work) and returns
 * elapsed milliseconds. Lower is faster.
 */
export function runMicroBenchmark(targetMs = 50): number {
  const start = nowMs();
  const sample = 'Aadhaar 2345 6789 0123 PAN ABCPE1234F email user@example.com ';
  const re = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
  let acc = 0;

  while (nowMs() - start < targetMs) {
    re.lastIndex = 0;
    const m = re.exec(sample);
    if (m) {
      acc += m.index;
    }
    for (let i = 0; i < 200; i++) {
      acc = (acc * 31 + i) & 0xffff;
    }
  }

  // Prevent dead-code elimination.
  if (acc < 0) {
    return 0;
  }
  return Math.round((nowMs() - start) * 100) / 100;
}

/**
 * Selects the execution tier ('fast' | 'balanced' | 'deep') from device capabilities
 * and an optional micro-benchmark duration.
 */
export function detectTier(env: DeviceEnv, benchmarkMs?: number): TierDecision {
  if (env.saveData === true) {
    return { tier: 'fast', reason: 'Data Saver (saveData) is enabled' };
  }

  const cores = env.hardwareConcurrency ?? 4;
  const memory = env.deviceMemory ?? 4;

  if (cores <= 2 || memory <= 2) {
    return {
      tier: 'fast',
      reason: `Low-resource device (cores=${cores}, memory=${memory}GB)`,
    };
  }

  if (benchmarkMs !== undefined && benchmarkMs > 90) {
    return {
      tier: 'fast',
      reason: `Slow CPU micro-benchmark (${benchmarkMs} ms)`,
    };
  }

  if (env.hasWebGPU === true && cores >= 8 && memory >= 8 && (benchmarkMs ?? 0) <= 60) {
    return {
      tier: 'deep',
      reason: `High-capability device with WebGPU (cores=${cores}, memory=${memory}GB)`,
    };
  }

  return {
    tier: 'balanced',
    reason: `Mid-tier device (cores=${cores}, memory=${memory}GB)`,
  };
}
