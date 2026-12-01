import { describe, expect, it } from 'vitest';
import { detectTier } from '../src/index.js';

describe('tier detection — mocked low/mid/high devices', () => {
  it('selects fast for low-end devices or saveData=true', () => {
    expect(detectTier({ hardwareConcurrency: 2, deviceMemory: 4, hasWebGPU: false }).tier).toBe('fast');
    expect(detectTier({ hardwareConcurrency: 8, deviceMemory: 16, hasWebGPU: true, saveData: true }).tier).toBe('fast');
    expect(detectTier({ hardwareConcurrency: 8, deviceMemory: 2 }).tier).toBe('fast');
    expect(detectTier({ hardwareConcurrency: 8, deviceMemory: 16 }, 95).tier).toBe('fast');
  });

  it('selects balanced for mid-tier devices or high-end without WebGPU', () => {
    expect(detectTier({ hardwareConcurrency: 4, deviceMemory: 8, hasWebGPU: false }).tier).toBe('balanced');
    expect(detectTier({ hardwareConcurrency: 8, deviceMemory: 16, hasWebGPU: false }).tier).toBe('balanced');
    expect(detectTier({ hardwareConcurrency: 8, deviceMemory: 16, hasWebGPU: true }, 65).tier).toBe('balanced');
  });

  it('selects deep for high-end devices with WebGPU and fast benchmark', () => {
    const res = detectTier({ hardwareConcurrency: 8, deviceMemory: 16, hasWebGPU: true }, 40);
    expect(res.tier).toBe('deep');
    expect(res.reason.toLowerCase()).toContain('webgpu');
  });

  it('handles empty DeviceEnv gracefully', () => {
    const res = detectTier({});
    expect(['fast', 'balanced', 'deep']).toContain(res.tier);
    expect(res.reason.length).toBeGreaterThan(0);
  });
});

