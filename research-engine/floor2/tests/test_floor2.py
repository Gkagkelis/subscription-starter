"""Έλεγχοι Floor 2.  python3 -I research-engine/floor2/tests/test_floor2.py"""
import os, sys
import numpy as np

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')))
from floor2 import capped_rake, capped_adjust, WEIGHT_CAP  # noqa: E402
from floor2 import ecological, ptv, rules, twofloor  # noqa: E402


def test_weight_cap_never_exceeded():
    rng = np.random.default_rng(0)
    n = 1000
    grp = rng.choice(['A', 'B', 'C'], size=n, p=[0.1, 0.3, 0.6])   # η Α είναι 10% στο δείγμα
    w, rep = capped_rake(np.ones(n), [(grp, {'A': 0.30, 'B': 0.30, 'C': 0.40})])   # στόχος 30% → θα χρειαζόταν ×3
    assert rep['max_ratio'] <= WEIGHT_CAP + 1e-9 and rep['min_ratio'] >= 0.5 - 1e-9
    a = next(r for r in rep['margins'] if r['group'] == 'A')
    assert a['achieved'] < 30 and a['under_represented'], a      # μένει υποεκπροσωπημένη, ΔΕΝ φουσκώνει


def test_capped_adjust_spain_case():
    # Ισπανία: απέχοντες 9% στο CIS, στόχος 27% → χρειαζόταν ×3· με όριο ×2 μένουν υποεκπροσωπημένοι
    f, ach, rep = capped_adjust({'ABST': 0.09, 'PP': 0.19, 'PSOE': 0.34, 'REST': 0.38}, {'ABST': 0.27, 'PP': 0.23, 'PSOE': 0.22, 'REST': 0.28})
    assert max(f.values()) <= 2 + 1e-9 and min(f.values()) >= 0.5 - 1e-9
    assert ach['ABST'] < 0.27 and abs(sum(ach.values()) - 1) < 1e-9


def test_ecological_recovers_known_matrix():
    rng = np.random.default_rng(1)
    T = np.array([[0.80, 0.15, 0.05], [0.10, 0.70, 0.20], [0.05, 0.05, 0.90]])
    n = 3000
    X = rng.dirichlet([3, 2, 4], size=n)
    Y = X @ T + rng.normal(0, 0.01, size=(n, 3))
    Y = np.clip(Y, 0, None); Y = Y / Y.sum(axis=1, keepdims=True)
    That = ecological.estimate(X, Y)
    assert np.abs(That - T).max() < 0.03, That
    assert np.allclose(That.sum(axis=1), 1)


def test_ecological_fit_with_regions_and_counts():
    rng = np.random.default_rng(2)
    T = np.array([[0.9, 0.1], [0.3, 0.7]])
    X = rng.dirichlet([2, 2], size=500) * 1000
    Y = (X / 1000) @ T * 1000
    res = ecological.fit(X, Y, ['a', 'b'], ['a', 'b'], groups=np.repeat(['N', 'S'], 250), n_boot=10)
    assert abs(ecological.table(res)['a']['a'] - 0.9) < 0.02
    assert 'N' in res['regional'] and res['p5'].shape == (2, 2)


def test_ptv_and_pooling():
    p = ptv.softmax_ptv({'EL': 8, 'NIKI': 6, 'FONI': 2}, ['EL', 'NIKI', 'FONI'], 1.5)
    assert p[0] > p[1] > p[2]
    cfg = twofloor.Floor2Config(blocs={'right': ['EL', 'NIKI', 'FONI'], 'abst': []})
    out = twofloor.person_party_probs(cfg, {'right': 0.6, 'abst': 0.4},
                                      donor_within={'right': {'EL': 0.6, 'NIKI': 0.2, 'FONI': 0.2}},
                                      transition_within={'right': {'EL': 0.4, 'NIKI': 0.4, 'FONI': 0.2}},
                                      ptv_within={'right': dict(zip(['EL', 'NIKI', 'FONI'], p))})
    assert abs(sum(out.values()) - 1) < 1e-9 and abs(out['abst'] - 0.4) < 1e-12
    assert abs(out['EL'] + out['NIKI'] + out['FONI'] - 0.6) < 1e-9     # το μπλοκ δεν αλλάζει μέγεθος


def test_rules_and_benchmark_closed_by_default():
    cfg = twofloor.Floor2Config(blocs={'right': ['EL', 'NIKI']})
    tot, bench = twofloor.aggregate(cfg, [{'EL': 0.5, 'NIKI': 0.5}], [1.0])
    assert bench is None and abs(tot['EL'] - 50) < 1e-9                 # το benchmark σε δημοσκοπήσεις είναι ΚΛΕΙΣΤΟ
    r = rules.estimate([{'party': 'x', 'pre': 3.2, 'result': 2.6}, {'party': 'y', 'pre': 2.8, 'result': 2.5}])
    assert r['near_threshold_factor'] == 1.0                            # < 3 ζεύγη → καμία διόρθωση


if __name__ == '__main__':
    fns = [v for k, v in dict(globals()).items() if k.startswith('test_')]
    for f in fns:
        f(); print('OK', f.__name__)
    print(f'{len(fns)}/{len(fns)} passed')
