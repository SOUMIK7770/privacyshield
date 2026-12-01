import { describe, expect, it } from 'vitest';
import { detectTier, runMicroBenchmark } from '../src/index.js';

describe('tiers and micro-benchmark', () => {
  it('selects fast for low-end or saveData devices', () => {
    expect(detectTier({ hardwareConcurrency: 2, deviceMemory: 4, hasWebGPU: false }).tier).toBe(
      'fast',
    );
    expect(detectTier({ hardwareConcurrency: 8, deviceMemory: 16, saveData: true }).tier).toBe(
      'fast',
    );
    expect(detectTier({ hardwareConcurrency: 4, deviceMemory: 2 }).tier).toBe('fast');
    expect(detectTier({ hardwareConcurrency: 4, deviceMemory: 4 }, 120).tier).toBe('fast');
  });

  it('selects balanced for mid-tier devices', () => {
    expect(detectTier({ hardwareConcurrency: 4, deviceMemory: 8, hasWebGPU: false }).tier).toBe(
      'balanced',
    );
  });

  it('selects deep for high-end devices with WebGPU', () => {
    expect(detectTier({ hardwareConcurrency: 8, deviceMemory: 16, hasWebGPU: true }, 40).tier).toBe(
      'deep',
    );
  });

  it('runs ~50 ms micro-benchmark', () => {
    const elapsed = runMicroBenchmark(45);
    expect(elapsed).toBeGreaterThanOrEqual(40);
    expect(elapsed).toBeLessThan(200);
  });
});
