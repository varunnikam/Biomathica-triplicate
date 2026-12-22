# Copyright 2026 Biomathica. Licensed under the Apache License, Version 2.0.
"""Makes test/reference.json with SciPy and statsmodels, which the JavaScript is compared against.
Run: pip install scipy statsmodels && python test/make_reference.py"""
import json, pathlib
import numpy as np
from scipy import stats
from statsmodels.stats.power import TTestIndPower, TTestPower
R = {"two": [], "matched": [], "tukey": [], "fisher": [], "size": []}
for d in (.3, .8, 1.5, 3):
    for n in (2, 3, 5, 12, 60):
        for a in (.05, .01):
            R["two"].append([n, d, a, TTestIndPower().power(d, n, a)])
            R["matched"].append([n, d, a, TTestPower().power(d, n, a)])
        for k in (3, 5):
            df = k * (n - 1); c = stats.studentized_range.isf(.05, k, df) / 2**.5; nc = d * (n / 2)**.5
            R["tukey"].append([n, k, d, float(stats.nct.sf(c, df, nc) + stats.nct.cdf(-c, df, nc))])
for d in (.5, 1, 1.2, 2):
    for p in (.8, .9):
        R["size"].append([d, p, int(np.ceil(TTestIndPower().solve_power(d, None, .05, p) - 1e-9)), int(np.ceil(TTestPower().solve_power(d, None, .05, p) - 1e-9))])
for n, p, q in ((4, .1, .9), (8, .2, .8), (15, .3, .7), (25, .05, .4)):
    s = sum(stats.binom.pmf(x, n, p) * stats.binom.pmf(y, n, q) for x in range(n + 1) for y in range(n + 1)
            if stats.fisher_exact([[x, n - x], [y, n - y]])[1] <= .05)
    R["fisher"].append([n, p, q, float(s)])
# statsmodels returns NaN for a few extreme cases with few degrees of freedom; leave those out
for key in ("two", "matched", "tukey"):
    kept = [v for v in R[key] if np.isfinite(v[-1])]
    print(key, "kept", len(kept), "of", len(R[key]))
    R[key] = kept
pathlib.Path(__file__).with_name("reference.json").write_text(json.dumps(R, default=float, allow_nan=False))
