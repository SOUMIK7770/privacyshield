import { describe, expect, it } from 'vitest';
import { Vault } from '../src/index.js';

describe('Vault (reversible tokens & AES-GCM export)', () => {
  it('maintains token consistency, rehydrates text, and clears cleanly', () => {
    const vault = new Vault();
    const t1 = vault.getOrCreateToken('PERSON', 'Rajesh Sharma');
    const t2 = vault.getOrCreateToken('PERSON', 'Rajesh Sharma');
    const t3 = vault.getOrCreateToken('PERSON', 'Priya Nair');

    expect(t1).toBe('[PERSON_1]');
    expect(t2).toBe('[PERSON_1]');
    expect(t3).toBe('[PERSON_2]');
    expect(vault.size()).toBe(2);

    expect(vault.rehydrateText('Hello [PERSON_1] and [PERSON_2]!')).toBe(
      'Hello Rajesh Sharma and Priya Nair!',
    );

    vault.clear();
    expect(vault.size()).toBe(0);
    expect(vault.resolve('[PERSON_1]')).toBeUndefined();
    expect(vault.rehydrateText('Hello [PERSON_1]')).toBe('Hello [PERSON_1]');
  });

  it('exports and imports encrypted vault via Web Crypto AES-GCM', async () => {
    const vault = new Vault();
    vault.getOrCreateToken('PERSON', 'Vikram Rao');
    vault.getOrCreateToken('EMAIL', 'vikram@example.org');

    const encrypted = await vault.exportEncrypted('super-secret-passphrase');
    expect(encrypted).not.toContain('Vikram Rao');
    expect(encrypted).not.toContain('vikram@example.org');

    const restored = new Vault();
    await restored.importEncrypted(encrypted, 'super-secret-passphrase');
    expect(restored.resolve('[PERSON_1]')).toBe('Vikram Rao');
    expect(restored.resolve('[EMAIL_1]')).toBe('vikram@example.org');

    await expect(restored.importEncrypted(encrypted, 'wrong-passphrase')).rejects.toThrow();
  });
});
