# PrivacyShield Benchmark Results

## Node Engine Benchmark (measured via `node eval/bench.ts`)

| Workload | Time (ms) | Notes |
| --- | ---: | --- |
| 1 KB mixed text | 0.28 | 46 findings |
| 100 KB mixed text | 8.69 | 4,602 findings |
| 1 MB mixed text | 77.22 | 47,127 findings (target < 300 ms) |
| 100 KB repeated digits | 6.16 | Pathological (target < 200 ms) |
| 100 KB repeated letters | 3.06 | Pathological (target < 200 ms) |
| 100 KB repeated dashes | 15.15 | Pathological (target < 200 ms) |

## Device / Browser Results (`eval/bench.html`)

- _Not yet measured on physical phones or slim laptops (run `eval/bench.html` on target devices and paste JSON outputs here)._
