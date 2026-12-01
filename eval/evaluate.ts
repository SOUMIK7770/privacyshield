import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scan, type EntityType } from '@privacyshield/core';

interface LabeledSpan {
  type: EntityType;
  start: number;
  end: number;
}

interface DatasetSample {
  id: number;
  category: string;
  text: string;
  spans: LabeledSpan[];
}

interface Metrics {
  tp: number;
  fp: number;
  fn: number;
}

function prf(m: Metrics): { precision: number; recall: number; f1: number } {
  const precision = m.tp + m.fp === 0 ? 1 : m.tp / (m.tp + m.fp);
  const recall = m.tp + m.fn === 0 ? 1 : m.tp / (m.tp + m.fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1 };
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataset = JSON.parse(readFileSync(resolve(__dirname, 'dataset.json'), 'utf8')) as DatasetSample[];
const thresholds = [0.4, 0.5, 0.65, 0.8];
const lines: string[] = [
  '# PrivacyShield Evaluation Accuracy Report',
  '',
  `Dataset: **${dataset.length}** seeded samples (positives + hard negatives).`,
  '',
];

for (const threshold of thresholds) {
  const perEntity = new Map<EntityType, Metrics>();
  const overall: Metrics = { tp: 0, fp: 0, fn: 0 };

  const bump = (type: EntityType, key: keyof Metrics) => {
    const cur = perEntity.get(type) ?? { tp: 0, fp: 0, fn: 0 };
    cur[key]++;
    perEntity.set(type, cur);
    overall[key]++;
  };

  for (const sample of dataset) {
    const preds = scan(sample.text, { threshold, includeIp: false });
    const matchedPreds = new Set<number>();

    for (const gold of sample.spans) {
      const hitIdx = preds.findIndex(
        (p, idx) =>
          !matchedPreds.has(idx) &&
          p.type === gold.type &&
          p.start < gold.end &&
          p.end > gold.start,
      );
      if (hitIdx !== -1) {
        matchedPreds.add(hitIdx);
        bump(gold.type, 'tp');
      } else {
        bump(gold.type, 'fn');
      }
    }

    preds.forEach((p, idx) => {
      if (!matchedPreds.has(idx)) {
        bump(p.type, 'fp');
      }
    });
  }

  const ov = prf(overall);
  lines.push(`## Threshold = ${threshold.toFixed(2)}`);
  lines.push(
    `Overall: Precision=${ov.precision.toFixed(4)}, Recall=${ov.recall.toFixed(4)}, F1=${ov.f1.toFixed(4)} (TP=${overall.tp}, FP=${overall.fp}, FN=${overall.fn})`,
  );
  lines.push('');
  lines.push('| Entity | TP | FP | FN | Precision | Recall | F1 |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');

  for (const [entity, m] of [...perEntity.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const s = prf(m);
    lines.push(
      `| ${entity} | ${m.tp} | ${m.fp} | ${m.fn} | ${s.precision.toFixed(4)} | ${s.recall.toFixed(4)} | ${s.f1.toFixed(4)} |`,
    );
  }
  lines.push('');
}

const outPath = resolve(__dirname, 'ACCURACY.md');
writeFileSync(outPath, lines.join('\n'), 'utf8');
console.log(lines.slice(0, 25).join('\n'));
console.log(`\nWrote ${outPath}`);
