"""Add metric 3D SMACOF coordinates to the public, fixed layout collection."""
# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "scipy==1.18.1", "scikit-learn==1.9.1", "threadpoolctl==3.8.0"]
# ///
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


def dissimilarity(data, n, core):
    pairs = np.asarray(data['links']).reshape(-1, 5)
    a, b, _, _, count = pairs[pairs[:, 1] < n].T
    upper = coo_matrix((count.astype(float), (a, b)), shape=(n, n))
    w = (upper + upper.T).tocsc()
    if core:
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


def fit(data, core):
    nodes = data['nodes'][:data['core']] if core else data['nodes']
    xy = np.array([node[5:7] if core else node[2:4] for node in nodes])
    xy -= xy.mean(axis=0)
    n = len(xy)
    d = dissimilarity(data, n, core)
    rng = np.random.default_rng(SEED)
    # Start near the archived plane with a nonzero third axis. The core fit
    # also gets classical MDS and two independently seeded random starts.
    starts = [np.column_stack((xy, rng.normal(0, .22, n)))]
    if core:
        center = np.eye(n) - np.ones((n, n)) / n
        vals, vecs = np.linalg.eigh(-.5 * center @ (d*d) @ center)
        starts += [vecs[:, -3:] * np.sqrt(np.maximum(vals[-3:], 0)), None, None]
    limit = 450 if core else 350
    trials = []
    for i, init in enumerate(starts):
        result = smacof(d, metric=True, n_components=3, init=init, n_init=1,
                        max_iter=limit, eps=1e-7 if core else 1e-6, n_jobs=1,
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
    rotation, _ = orthogonal_procrustes(pos, np.column_stack((xy, np.zeros(n))))
    pos = pos @ rotation
    if np.linalg.matrix_rank(pos) != 3:
        raise ValueError('Degenerate 3D fit')
    return (pos * (.70 / np.linalg.norm(pos, axis=1).max())).round(6).tolist()


if __name__ == '__main__':
    data = json.loads((DATA / 'network.json').read_text())
    output = DATA / 'layouts.json'
    layouts = json.loads(output.read_text())
    if data['dataset'] != layouts['dataset']:
        raise ValueError('Regenerate layouts.R for the current dataset first')
    with threadpool_limits(limits=1):
        for scope in ['core', 'all']:
            layouts[scope]['smacof3'] = fit(data, scope == 'core')
    output.write_text(json.dumps(layouts, separators=(',', ':'), allow_nan=False) + '\n')
