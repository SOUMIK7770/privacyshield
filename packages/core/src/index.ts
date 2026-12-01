export const version = '0.1.0';

export * from './types.js';
export { scan, redact } from './engine.js';
export { InMemoryTokenVault, Vault, maskFinding, applyMasking } from './masking.js';
export { buildAuditRecord, hashSaltedValue, toJson, toCsv } from './audit.js';
export type { AuditMeta } from './audit.js';
export { detectTier, runMicroBenchmark } from './tiers.js';

export { isValidVerhoeff, computeVerhoeffCheckDigit } from './validators/verhoeff.js';
export { isValidLuhn, computeLuhnCheckDigit } from './validators/luhn.js';
export { isValidGstinChecksum, computeGstinCheckChar } from './validators/gstin.js';
export { shannonEntropy, hasHighEntropy } from './validators/entropy.js';
export { normalizeUnicodeDigits, stripSeparators } from './validators/normalize.js';

export { detectAadhaar } from './detectors/aadhaar.js';
export { detectPan } from './detectors/pan.js';
export { detectCard } from './detectors/card.js';
export { detectEmail } from './detectors/email.js';
export { detectPhone } from './detectors/phone.js';
export { detectUpi } from './detectors/upi.js';
export { detectIfsc } from './detectors/ifsc.js';
export { detectBankAccount } from './detectors/bankAccount.js';
export { detectPassport } from './detectors/passport.js';
export { detectGstin } from './detectors/gstin.js';
export { detectVoterId } from './detectors/voterId.js';
export { detectDl } from './detectors/dl.js';
export { detectDob } from './detectors/dob.js';
export { detectSecret } from './detectors/secret.js';
export { detectIp } from './detectors/ip.js';

export * from './image/index.js';
export {
  detectPerson,
  detectAddress,
  detectPin,
  detectNerGazetteer,
  GazetteerNerProvider,
} from './ner/gazetteer.js';
export type { NerProvider } from './ner/gazetteer.js';
