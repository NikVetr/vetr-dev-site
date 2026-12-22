"""Fit the catalog's fixed SMACOF maps or recreate the full archive's 3D map."""
# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "scipy==1.18.1", "scikit-learn==1.9.1", "threadpoolctl==3.8.0"]
# ///
import argparse
import json
from pathlib import Path

import numpy as np
from scipy.linalg import orthogonal_procrustes
from scipy.sparse import coo_matrix, eye
from scipy.sparse.linalg import splu
from scipy.spatial.distance import pdist, squareform
from sklearn.manifold import smacof
from threadpoolctl import threadpool_limits

DATA = Path(__file__).parent / 'data'
SEED = 2026122022


def dissimilarity(data, ids, wide):
    n = len(ids)
    pairs = np.asarray(data['links']).reshape(-1, 5)
    index = np.full(len(data['nodes']), -1)
    index[ids] = np.arange(n)
    pairs[:, :2] = index[pairs[:, :2]]
    a, b, _, _, count = pairs[(pairs[:, :2] >= 0).all(axis=1)].T
    upper = coo_matrix((count.astype(float), (a, b)), shape=(n, n))
    w = (upper + upper.T).tocsc()
    if not wide:
        d = w.toarray()
    else:
        # Katz H = (I - beta W)^(-1) W. Solve in blocks to bound working memory.
        solver = splu((eye(n, format='csc') - data['beta'] * w).tocsc())
        d = np.empty((n, n))
        for j in range(0, n, 64):
            d[:, j:j+64] = solver.solve(w[:, j:j+64].toarray())
        if np.max(np.abs(d - d.T)) > 1e-8 or d.min() < -1e-8:
            raise ValueError('Invalid Katz affinity matrix')
        d = (d + d.T) / 2
    np.maximum(d, 0, out=d)
    np.sqrt(1 + d, out=d)
    np.reciprocal(d, out=d)
    np.fill_diagonal(d, 0)
    return d


def fit(d, xy, dim, wide):
    xy = np.asarray(xy, dtype=float)
    xy -= xy.mean(axis=0)
    n = len(xy)
    rng = np.random.default_rng(SEED)
    starts = [np.column_stack((xy, rng.normal(0, .22, n))) if dim == 3 else xy]
    if not wide:
        center = np.eye(n) - np.ones((n, n)) / n
        vals, vecs = np.linalg.eigh(-.5 * center @ (d*d) @ center)
        starts += [vecs[:, -dim:] * np.sqrt(np.maximum(vals[-dim:], 0)), None, None]
    limit = 350 if wide else 3000
    trials = []
    for i, init in enumerate(starts):
        result = smacof(d, metric=True, n_components=dim, init=init, n_init=1,
                        max_iter=limit, eps=1e-6 if wide else 1e-7, n_jobs=1,
                        random_state=SEED+i, normalized_stress='auto', return_n_iter=True)
        if len(result) != 3:
            raise ValueError('Incomplete metric SMACOF result')
        pos, raw, steps = result
        if pos is None or raw is None:
            raise ValueError('No SMACOF solution found')
        stress = float(np.sqrt(raw / np.square(pdist(pos)).sum()))
        print(f'{n} families, start {i+1}: stress-1={stress:.6f}, iterations={steps}/{limit}', flush=True)
        trials.append((raw, pos))
    raw, pos = min(trials, key=lambda trial: trial[0])
    if not np.isclose(raw, np.square(pdist(pos)-squareform(d, checks=False)).sum(), rtol=1e-7):
        raise ValueError('SMACOF stress check failed')
    # A rigid orientation change keeps the initial camera familiar.
    pos -= pos.mean(axis=0)
    rotation, _ = orthogonal_procrustes(pos, np.column_stack((xy, np.zeros(n))) if dim == 3 else xy)
    pos = pos @ rotation
    if np.linalg.matrix_rank(pos) != dim:
        raise ValueError('Degenerate fit')
    return (pos * (.70 / np.linalg.norm(pos, axis=1).max())).round(6).tolist()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--all', action='store_true', help='Fit the full archive instead of the catalog')
    wide = parser.parse_args().all
    data = json.loads((DATA / 'network.json').read_text())
    output = DATA / ('layouts.json' if wide else 'focus.json')
    layouts = json.loads(output.read_text())
    if data['dataset'] != layouts['dataset']:
        raise ValueError('Regenerate layouts.R for the current dataset first')
    with threadpool_limits(limits=1):
        ids = list(range(len(data['nodes']))) if wide else layouts['ids']
        d = dissimilarity(data, ids, wide)
        xy = [data['nodes'][i][2:4] for i in ids]
        if not wide:
            xy = layouts['focus']['smacof'] = fit(d, xy, 2, wide)
        layouts['all' if wide else 'focus']['smacof3'] = fit(d, xy, 3, wide)
    output.write_text(json.dumps(layouts, separators=(',', ':'), allow_nan=False) + '\n')
