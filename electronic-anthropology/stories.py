"""Regenerate the public, aggregate comparisons in the research stories."""
import argparse
from collections import Counter, defaultdict
import gzip
import hashlib
from itertools import combinations
import json
from pathlib import Path
from random import Random
import subprocess

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import numpy as np

HERE = Path(__file__).resolve().parent
DATA = HERE / 'data'
LINEAGE = {0, 10, 11, 12, 23, 24}


def affiliations(password_file, dataset):
    blob = (DATA / 'research.bin').read_bytes()
    password = password_file.read_bytes().rstrip(b'\r\n')
    key = hashlib.pbkdf2_hmac('sha256', password, blob[:16], 1_200_000, dklen=32)
    body = AESGCM(key).decrypt(blob[16:28], blob[28:], dataset.encode())
    records = json.loads(gzip.decompress(body))
    if records['dataset'] != dataset:
        raise ValueError('Private and public data do not match.')
    return records['roles']


def sample(roles, nodes, include, mode='all'):
    """Combine repeated role observations into a bit mask per person and organization."""
    people = defaultdict(dict)
    for i in sorted(include):
        if mode == 'strict' and nodes[i]['kind'] in ('group', 'program'):
            continue
        for p, k, year, indexed, *extra in roles[i]:
            if mode == 'dated' and year > 2026:
                continue
            if mode == 'strict' and (indexed or k == 3 or (len(extra) > 2 and 'flag' in extra[-1])):
                continue
            people[p][i] = people[p].get(i, 0) | (1 << k)
    return people


def compare(people, nodes, original, seed, *, cause=False, kind=False, include_core=True):
    # Each slot keeps its person, role mask, research group and size stratum.
    sizes = Counter(i for row in people.values() for i in row)
    groups = defaultdict(list)
    orgs, owners, pairs = [], [], []
    for p, row in people.items():
        start = len(orgs)
        for i, role in row.items():
            size = 1 if sizes[i] == 1 else 2 if sizes[i] < 10 else 3
            group = (role, i < original, size, nodes[i]['causes'][0] if cause else '',
                     nodes[i]['kind'] if kind else '')
            groups[group].append(len(orgs))
            orgs.append(i)
            owners.append(p)
        pairs.extend(combinations(range(start, len(orgs)), 2))
    count = len(orgs)
    pools = [[] for _ in orgs]
    for group in groups.values():
        for i in group:
            pools[i] = group
    left, right = np.asarray(pairs).T
    n = len(nodes)
    levels = np.array([{'explicit': 1, 'origin': 2, 'comparison': 3}.get(v['tier'], 4) for v in nodes])
    owner_index = np.repeat(np.arange(len(people)), [len(row) for row in people.values()])
    tags = sorted({nodes[i]['causes'][0] for i in sizes})
    primary = np.array([tags.index(v['causes'][0]) if i in sizes else -1 for i, v in enumerate(nodes)])

    def measure(labels):
        x = np.asarray(labels)
        a, b = x[left], x[right]
        same = primary[a] == primary[b]
        # Within-cause shares use both endpoints of every pair. A same-cause pair contributes twice.
        totals = np.bincount(np.concatenate((primary[a], primary[b])), minlength=len(tags))
        within = 2 * np.bincount(primary[a[same]], minlength=len(tags))
        stats = [same.mean(), *(within / np.maximum(1, totals))]
        for level in (3, 2):
            selected = levels <= level
            hits = selected[a] & selected[b]
            unique = np.unique(np.minimum(a[hits], b[hits]) * n + np.maximum(a[hits], b[hits]))
            multi = (np.bincount(owner_index, weights=selected[x]) >= 2).sum()
            stats.extend([multi, len(unique), hits.sum()])
        return np.array(stats), totals

    observed, totals = measure(orgs)

    def run(chain):
        pick = Random(seed + 1013 * chain).randrange
        labels = orgs.copy()
        linked = {p: set(row) for p, row in people.items()}

        def step(attempts):
            for _ in range(attempts):
                i = pick(count)
                pool = pools[i]
                j = pool[pick(len(pool))]
                a, b, p, q = labels[i], labels[j], owners[i], owners[j]
                if b in linked[p] or a in linked[q]:
                    continue
                linked[p].remove(a)
                linked[p].add(b)
                linked[q].remove(b)
                linked[q].add(a)
                labels[i], labels[j] = b, a

        step(25 * count)
        for _ in range(125):
            step(3 * count)
            yield measure(labels)[0]
        if any(Counter(orgs[i] for i in g) != Counter(labels[i] for i in g) for g in groups.values()):
            raise ValueError('An organization margin changed.')
        if any(len(linked[p]) != len(row) for p, row in people.items()):
            raise ValueError('A person margin changed.')

    draws = np.array([stats for chain in range(4) for stats in run(chain)])
    result = {}
    if not cause:
        cause_rows = {}
        for i, name in enumerate(['overall', *tags]):
            total = int(totals[i - 1]) if i else len(left)
            values = draws[:, i]
            cause_rows[name] = dict(within=round(float(observed[i]) * total), total=total,
                                    mean=float(values.mean()), interval=np.quantile(values, [.025, .975]).tolist())
        result['causes'] = cause_rows
    if not include_core:
        return result
    for offset, name in ((-6, 'core'), (-3, 'narrow')):
        result[name] = [dict(observed=int(observed[i]), draws=sorted(draws[:, i].astype(int).tolist()))
                        for i in range(offset, offset + 3)]
    return result


def build(password_file):
    network = json.loads((DATA / 'network.json').read_text())
    graph = json.loads(subprocess.check_output(['node', 'cli.mjs'], cwd=HERE, input=b'{}'))
    nodes = graph['nodes']
    ids = {i for i, v in enumerate(nodes) if v['included']}
    roles = affiliations(password_file, network['dataset'])
    people = sample(roles, nodes, ids)
    projection = Counter(edge for row in people.values() for edge in combinations(sorted(row), 2))
    if projection != Counter({(e['a'], e['b']): e['weight'] for e in graph['edges']}):
        raise ValueError('Professional links differ from the public map.')
    catalog = [[i, nodes[i]['tier'], nodes[i]['kind'], nodes[i]['causes'][0]] for i in sorted(ids)]
    result = {'dataset': network['dataset'], 'catalog': catalog}
    # Use the same date rules for published counts and the optional private list.
    paths = dict(fields={i: nodes[i]['causes'][0] for i in sorted(ids)},
                 roles=[[row[:4] for row in entries] for entries in roles])
    result['paths'] = json.loads(subprocess.check_output(
        ['node', 'story-paths.mjs'], cwd=HERE, input=json.dumps(paths).encode()))
    for key, seed, mode, kind, cause in [
        ('base', 704, 'all', False, False), ('type', 1005, 'all', True, False),
        ('field', 761, 'all', False, True), ('both', 818, 'all', True, True),
        ('strict', 723, 'strict', False, False), ('dated', 799, 'dated', False, False),
        ('omit', 952, 'omit', True, True),
    ]:
        print('Simulating', key, flush=True)
        subset = people if mode == 'all' else sample(roles, nodes, ids - LINEAGE if mode == 'omit' else ids, mode)
        result[key] = compare(subset, nodes, network['core'], seed, cause=cause, kind=kind,
                              include_core=mode in ('all', 'omit'))
    (DATA / 'stories.json').write_text(json.dumps(result, ensure_ascii=False, allow_nan=False,
                                                separators=(',', ':')) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--password-file', required=True, type=Path)
    build(parser.parse_args().password_file)
