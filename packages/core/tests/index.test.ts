import { describe, expect, it } from 'vitest';
import { version } from '../src/index.js';

describe('@privacyshield/core', () => {
  it('exports a semantic version string', () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
