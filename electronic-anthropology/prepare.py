"""Build the public organization projection and optionally a separate local overlay."""

import argparse
import csv
import gzip
import hashlib
import io
import itertools
import json
import os
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

from followup import RESULTS_SHA256, import_results
from reports import import_reports
from day_support import day_projection, supported_days

HERE = Path(__file__).resolve().parent
ROOT = 'ea-network-expansion23/'
GROUPS = ['Core EA', 'Funders / giving', 'AI / rationality', 'Animal welfare', 'Global health', 'Context']
LAYERS = ['staff', 'leadership', 'board', 'other']
# The final position is a category, never a calendar year.
ALL = 2027
AUDIT = 'analysis/results/round23/current_adjudicated_role_audit.csv'


def read_rows(bundle: ZipFile, path: str, manifest: dict):
    content = bundle.read(ROOT + path)
    if hashlib.sha256(content).hexdigest() != manifest[path]:
        raise ValueError(f'Invalid checksum for {path}')
    return list(csv.DictReader(io.StringIO(content.decode('utf-8-sig'))))


def write_json(path: Path, data: dict):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + '\n')
    print(f'{path} ({path.stat().st_size:,} bytes)')


def bucket(row):
    stamp = row['guaranteed_start'] or row['possible_end']
    year = int(stamp[:4]) if stamp else ALL
    if stamp and year >= ALL:
        raise ValueError(f'Unexpected year {year}')
    return year


def projection(read, audit, *, baseline=True) -> tuple[dict, dict]:
    catalog = read('mds/organization_centrality.csv')
    catalog.sort(key=lambda r: (r['primary'] != 'True', r['name']))
    ids = {r['name']: i for i, r in enumerate(catalog)}
    core = sum(r['primary'] == 'True' for r in catalog)
    coords = {(r['layout'], r['organization']): [round(float(r['x']), 6), round(float(r['y']), 6)]
              for r in read('mds/layout_coordinates.csv')}

    # Each vector records the first usable year by role, with and without index snippets.
    # 0 = no qualifying role. Conservative period-only evidence enters at the upper bound.
    people = defaultdict(dict)
    for r in audit:
        family = ids[r['org_family']]
        years = people[r['person_id']].setdefault(family, [0] * 8)
        year = bucket(r)
        k = LAYERS.index(r['network_layer'])
        years[k] = min(years[k] or ALL, year)
        if r['indexed_only'] == 'False':
            years[k+4] = min(years[k+4] or ALL, year)
        elif r['indexed_only'] != 'True':
            raise ValueError('Missing access flag')

    # Pattern numbers encode common date/role combinations, never a person key.
    patterns = {}
    members = [Counter() for _ in catalog]
    shared = Counter()
    for roles in people.values():
        for f, years in sorted(roles.items()):
            key = tuple(years)
            roles[f] = patterns.setdefault(key, len(patterns))
            members[f][roles[f]] += 1
        for a, b in itertools.combinations(sorted(roles), 2):
            shared[a, b, roles[a], roles[b]] += 1

    nodes = []
    for i, record in enumerate(catalog):
        name = record['name']
        if not members[i] or bool(i < core) != (record['group'] != 'Context'):
            raise ValueError(f'Invalid family {name}')
        nodes.append([name, GROUPS.index(record['group']), *coords['all_katz', name],
                      list(itertools.chain.from_iterable(sorted(members[i].items()))),
                      *(coords['primary_direct', name] if i < core else [])])

    links = []
    weights = Counter()
    for (a, b, lhs, rhs), count in sorted(shared.items()):
        links.extend([a, b, lhs, rhs, count])
        weights[a, b] += count
    pairs = read('network_pairs.csv')
    for r in pairs:
        key = tuple(sorted((ids[r['organization_a']], ids[r['organization_b']])))
        if weights[key] < int(r['public_shared_people']) or (baseline and weights[key] != int(r['public_shared_people'])):
            raise ValueError(f'Weight mismatch for {key}')
    if baseline and (core, len(ids), len(people), len(pairs), len(weights)) != (38, 4959, 2341, 703, 40272):
        raise ValueError('Unexpected Expansion 23 projection')
    beta = next(float(r['beta']) for r in read('analysis/results/round22/sensitivity_scenarios.csv')
                if r['scenario_id'] == 'all_public__primary_only__a50')
    return dict(version=23, core=core, groups=GROUPS, beta=beta, nodes=nodes,
                patterns=list(patterns), links=links), people


def disclosures(read):
    groups = {}
    for r in read('relationships.csv'):
        if r['user_supplied'] != 'False':
            continue
        group = groups.setdefault(r['relationship_group_id'], dict(r, sources=[], directions=[]))
        if r['relationship_type'] != group['relationship_type'] or (
            {r['person_a_id'], r['person_b_id']} != {group['person_a_id'], group['person_b_id']}
        ):
            raise ValueError('Inconsistent disclosure group')
        direction = [r['direction'], group['person_a_id'] == r['person_a_id']]
        if direction not in group['directions']:
            group['directions'].append(direction)
        group['sources'].append([r['source_url'], r['evidence_tier'], r['indexed_only'] == 'True',
                                 r['source_locator'] or r['evidence_locator']])
        for url in json.loads(r['corroborating_source_urls'] or '[]'):
            group['sources'].append([url, 'corroborating_source', False, ''])
    yield from groups.values()


def local_overlay(rows, people, fingerprint, *, baseline=True):
    # One disclosure group can span many pairs. Keep only counts by family, role and type.
    paths = Counter()
    for r in rows:
        for a, x in people.get(r['person_a_id'], {}).items():
            for b, y in people.get(r['person_b_id'], {}).items():
                if a != b:
                    pair = (a, b, x, y) if a < b else (b, a, y, x)
                    paths[(*pair, r['relationship_type'])] += 1
    if baseline and len({p[:2] for p in paths}) != 2923:
        raise ValueError('Personal path count differs from the reviewed release')
    return dict(dataset=fingerprint, paths=[[*key, v] for key, v in sorted(paths.items())])


def research_data(read, data, rows, overlay, audit, reviews, sections, flags, reports, dispatch):
    names = {r['person_id']: r['name'] for r in read('people.csv')}
    ids = {key: i for i, key in enumerate(names)}
    families = {node[0]: i for i, node in enumerate(data['nodes'])}
    extra = {}
    if reports:
        observations = {r['observation_id']: r['person_id'] for r in audit if 'observation_id' in r}
        extra['reports'] = import_reports(reports, dispatch, ids, families, observations, flags)
        current = json.loads((dispatch / 'leadership.json').read_text())
        if not current or any(name not in families or not item['roles'] or not item['url'].startswith('https://')
                              for name, item in current.items()):
            raise ValueError('Invalid leadership snapshot')
        extra['leadership'] = {families[name]: item for name, item in current.items()}
    roles = [[] for _ in families]
    for r in audit:
        role = [
            ids[r['person_id']], LAYERS.index(r['network_layer']), bucket(r),
            r['indexed_only'] == 'True', r['role_title'], r['source_url']]
        if 'evidence' in r:
            role.append(r['evidence'])
        elif r['observation_id'] in flags:
            role.append(dict(flag=', '.join(sorted(set(flags[r['observation_id']])))))
        interval = supported_days(r)
        if interval:
            if len(role) == 6:
                role.append(None)
            role.append(interval)
        roles[families[r['org_family']]].append(role)
    ties = [[ids[r['person_a_id']], ids[r['person_b_id']], r['relationship_type'],
             r['relationship_status'], r['indexed_only'] == 'True', r['source_url'], r['sources'],
             r['directions']] for r in rows]
    return dict(**overlay, **extra, daySupport=True, names=list(names.values()), roles=roles, ties=ties,
                reviews={ids[i]: v for i, v in reviews.items()},
                sections={families[f]: v for f, v in sections.items()})


def encrypt_research(records: dict, password_file: Path):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    password = password_file.read_bytes().rstrip(b'\r\n')
    if not password or b'\n' in password or b'\r' in password:
        raise ValueError('Expected a single nonempty password line.')
    password.decode('utf-8')
    salt, nonce = os.urandom(16), os.urandom(12)
    key = hashlib.pbkdf2_hmac('sha256', password, salt, 1_200_000, dklen=32)
    packed = gzip.compress(json.dumps(records, separators=(',', ':')).encode())
    aad = records['dataset'].encode()
    encrypted = salt + nonce + AESGCM(key).encrypt(nonce, packed, aad)
    (HERE / 'data' / 'research.bin').write_bytes(encrypted)
    print(f'Encrypted {len(encrypted):,} bytes for password access.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--results', type=Path, help='December research-results.zip')
    parser.add_argument('--dispatch', type=Path, help='Original assignments and ownership directory')
    parser.add_argument('--reports', type=Path, help='December reports.zip for the private research view')
    parser.add_argument('--round2', type=Path, help='Second dispatch directory with the leadership snapshot')
    parser.add_argument('--private', type=Path, help='Write local relationship overlay outside the site')
    parser.add_argument('--password-file', type=Path, help='Encrypt the private view with a one-line UTF-8 password file outside the checkout')
    args = parser.parse_args()
    if bool(args.results) != bool(args.dispatch):
        parser.error('Use --results and --dispatch together.')
    if bool(args.reports) != bool(args.round2) or (args.reports and not (args.results and args.password_file)):
        parser.error('Use --reports and --round2 together with --results, --dispatch and --password-file.')
    if any(p and p.resolve().is_relative_to(HERE.parent) for p in (args.private, args.password_file)):
        parser.error('Keep private files outside the site checkout.')
    csv.field_size_limit(10**8)
    with ZipFile(args.archive) as bundle:
        manifest = json.loads(bundle.read(ROOT + 'manifest_sha256.json'))
        if manifest['expansion'] != 23:
            raise ValueError('Expected Expansion 23')
        hashes = {r['path']: r['sha256'] for r in manifest['files']}

        def read(path):
            return read_rows(bundle, path, hashes)

        audit = read(AUDIT)
        data, people = projection(read, audit)
        data['dataset'] = hashes[AUDIT]
        reviews, sections, flags = {}, {}, {}
        rows = list(disclosures(read))
        overlay = local_overlay(rows, people, data['dataset'])
        if args.results:
            additions, reviews, sections, flags = import_results(args.results, args.dispatch, audit)
            audit.extend(additions)
            data, people = projection(read, audit, baseline=False)
            data['layoutDataset'] = hashes[AUDIT]
            data['followup'] = dict(date='2026-12-20', included=len(additions),
                                    review=sum(map(len, reviews.values())))
            digest = hashlib.sha256(json.dumps(data, sort_keys=True).encode() + RESULTS_SHA256.encode())
            data['dataset'] = digest.hexdigest()
            overlay = local_overlay(rows, people, data['dataset'], baseline=False)
        data['days'] = day_projection(audit, {node[0]: i for i, node in enumerate(data['nodes'])}, LAYERS)
        if args.private or args.password_file:
            if args.private:
                with os.fdopen(os.open(args.private, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'w') as f:
                    json.dump(overlay, f, separators=(',', ':'))
                print(f'Private overlay saved to {args.private}')
            if args.password_file:
                records = research_data(read, data, rows, overlay, audit, reviews, sections, flags,
                                        args.reports, args.round2)
                encrypt_research(records, args.password_file)
        write_json(HERE / 'data/network.json', data)


if __name__ == '__main__':
    main()
