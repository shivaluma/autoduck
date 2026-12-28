fairness S3.18 62fed3b3ad6b: 35946 races of 8 identical ducks, NORMAL card (the last two lose), only races with a mid-race ROLLBACK among seeds #300000..#1500000.

Expected per slot: win 12.50 %, last 12.50 %, bottom two 25.00 % (95 % interval of one slot's bottom-two share: ± 0.45 points).

| Slot | wins % | last % | bottom two % | mean final rank |
|---|---|---|---|---|
| 1 | 12.56 | 12.57 | 25.08 | 4.503 |
| 2 | 12.68 | 12.60 | 25.27 | 4.508 |
| 3 | 12.11 | 12.40 | 24.63 | 4.486 |
| 4 | 12.49 | 12.63 | 25.24 | 4.508 |
| 5 | 12.37 | 12.17 | 24.89 | 4.498 |
| 6 | 12.46 | 12.24 | 24.86 | 4.503 |
| 7 | 12.69 | 12.77 | 25.30 | 4.500 |
| 8 | 12.64 | 12.63 | 24.73 | 4.494 |

| Test against equal odds | range over slots | chi-square (df) | p |
|---|---|---|---|
| wins by slot | 12.11–12.69 % | 7.64 (7) | 0.365 |
| last place by slot | 12.17–12.77 % | 8.83 (7) | 0.264 |
| bottom two by slot | 24.63–25.30 % | 7.90 (7) | 0.342 |
| which pair loses (28 pairs, 1284 expected each) | 1210–1348 races | 23.96 (27) | 0.633 |

| Mid-race event | races | bottom two by slot, range | chi-square (7) | p |
|---|---|---|---|---|
| ROLLBACK | 35946 | 24.63–25.30 % | 7.90 | 0.342 |

| Final-stretch event | races | bottom two by slot, range | chi-square (7) | p |
|---|---|---|---|---|
| FLASH_FLOOD | 7250 | 24.26–25.94 % | 6.27 | 0.510 |
| WHIRLPOOL | 7168 | 24.23–25.49 % | 3.59 | 0.827 |
| GUST | 5403 | 23.80–26.00 % | 9.00 | 0.252 |
| BREAD_RAIN | 4667 | 24.06–25.50 % | 3.19 | 0.867 |
| CROCODILE | 6049 | 24.35–25.86 % | 5.62 | 0.587 |
| MOTHER_DUCK | 5409 | 24.27–25.62 % | 4.51 | 0.721 |

Race length: median 61.0 s, shortest 59.5 s, longest 64.1 s. Races that hit the tick limit: 0. Results that are not a full ranking: 0.
