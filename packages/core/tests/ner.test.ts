import { describe, expect, it } from 'vitest';
import { GazetteerNerProvider, scan } from '../src/index.js';

describe('NER gazetteer (PERSON, ADDRESS, PIN)', () => {
  it('detects names via honorifics, Name: label, S/o, and Indian names list', () => {
    expect(scan('Meet Dr. Rajesh Sharma today').map((f) => f.type)).toContain('PERSON');
    expect(scan('Applicant: Priya Nair').map((f) => f.type)).toContain('PERSON');
    expect(scan('Rohan Verma S/o Suresh Verma').map((f) => f.type)).toContain('PERSON');
    expect(scan('Contact Ananya Patel for review').map((f) => f.type)).toContain('PERSON');
  });

  it('detects addresses with address keywords', () => {
    const res = scan('Address: Flat 402, MG Road, Sector 14');
    expect(res.some((f) => f.type === 'ADDRESS')).toBe(true);
  });

  it('detects 6-digit PIN only with postal/PIN context', () => {
    expect(scan('PIN code: 560001').map((f) => f.type)).toContain('PIN');
    expect(scan('Ticket number 560001').some((f) => f.type === 'PIN')).toBe(false);
  });

  it('exposes GazetteerNerProvider implementing NerProvider', async () => {
    const provider = new GazetteerNerProvider();
    const hits = await provider.detect('Shri Vikram Rao, PIN 110001');
    expect(hits.some((h) => h.type === 'PERSON')).toBe(true);
    expect(hits.some((h) => h.type === 'PIN')).toBe(true);
  });
});
