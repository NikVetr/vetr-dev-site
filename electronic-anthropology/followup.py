"""Reconcile the December research returns against their assigned Expansion 23 keys."""

import csv
import hashlib
import io
import re
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from zipfile import ZipFile

RESULTS_SHA256 = '0fe78deb646d384798a6f19f1528fbd6c86b881e0b743138065b468cb5085342'
PACKETS = [f'H{i:02}' for i in range(1, 14)] + ['R01']
STAMP = r'\d{4}(?:-\d{2}(?:-\d{2})?)?'
PLANNED = re.compile(r'prospective|future|scheduled|planned|expected|proposed|intended|pending|forthcoming', re.I)


def csv_rows(blob: bytes):
    return list(csv.DictReader(io.StringIO(blob.decode('utf-8-sig'))))


def evidence_date(claim):
    """Use a supported point or conservative upper bound. Retain free text separately."""
    start, end, observed = (claim[k] for k in ('start', 'end', 'observation_date'))
    for stamp in (start, end, observed):
        if stamp:
            if not re.fullmatch(STAMP, stamp):
                raise ValueError('Invalid date in ' + claim['claim_id'])
            date.fromisoformat((stamp + '-01-01')[:10])
    if start and end and start[:4] > end[:4]:
        raise ValueError('Reversed term in ' + claim['claim_id'])
    if start or observed or end:
        return start or observed or end
    window = claim['reporting_window'].strip()
    match = re.fullmatch(rf'(?:(?:by|before|through) |{STAMP}/)?({STAMP})', window, re.I)
    return match[1] if match else ''


def decision(claim, status, source, families, observations):
    """Return a review reason or an empty string for a graph observation."""
    if claim['disposition'] not in ('add', 'confirm'):
        return {'correct': 'Proposed correction', 'dispute': 'Disputed', 'unresolved': 'Unresolved',
                'possible_duplicate': 'Possible duplicate'}[claim['disposition']]
    if status not in ('reviewed', 'partial'):
        return 'Identity or access needs review'
    if source['access'] not in ('direct', 'archived', 'secondary') or not all(
            claim[k].strip() for k in ('locator', 'support', 'identity_basis', 'title', 'layer')):
        return 'Insufficient evidence'
    if claim['family'] not in families:
        return 'Family outside map or unspecified'
    ids = claim['observation_ids'].split()
    if ids and not any(observations[i]['org_family'] == claim['family'] for i in ids):
        return 'Family differs from cited observations'
    if PLANNED.search(claim['date_semantics']) or evidence_date(claim)[:4] > '2026':
        return 'Planned or future role'
    return ''


def import_results(archive: Path, dispatch: Path, baseline):
    if hashlib.sha256(archive.read_bytes()).hexdigest() != RESULTS_SHA256:
        raise ValueError('Expected the reviewed December research-results.zip')
    owners = {r['work_key']: r['packet'] for r in csv_rows((dispatch / 'ownership.csv').read_bytes())}
    roster = {r['work_key']: r for r in csv_rows((dispatch / 'assignments/R01/WORKLIST.csv').read_bytes())}
    observations = {r['observation_id']: r for r in baseline}
    families = {r['org_family'] for r in baseline}
    people = {r['person_id'] for r in baseline}
    additions = []
    reviews = defaultdict(list)
    flags = defaultdict(list)
    sections = defaultdict(list)
    reasons = Counter()
    progress = {}
    seen = set()
    with ZipFile(archive) as outer:
        if sorted(outer.namelist()) != [p + '-results.zip' for p in PACKETS]:
            raise ValueError('Unexpected research packets')
        for packet in PACKETS:
            with ZipFile(io.BytesIO(outer.read(packet + '-results.zip'))) as z:
                files = {Path(n).stem: csv_rows(z.read(n)) for n in z.namelist() if n.endswith('.csv')}
            for name in ['sources', 'progress'] + (['entries', 'sections'] if packet == 'R01' else ['claims']):
                for row in files[name]:
                    if row['packet'] != packet or (name != 'sources' and owners.get(row['work_key']) != packet):
                        raise ValueError(f'{packet} {name} contains a foreign assignment')
            sources = {r['source_id']: r for r in files['sources']}
            if len(sources) != len(files['sources']) or any(not r['url'].startswith('https://') for r in sources.values()):
                raise ValueError('Invalid source catalog in ' + packet)
            for r in files['progress']:
                key = r['work_key']
                if key in progress or (packet != 'R01' and key not in people):
                    raise ValueError('Invalid progress key in ' + packet)
                progress[key] = r['status']
            if packet == 'R01':
                entries = defaultdict(list)
                for r in files['entries']:
                    source = sources[r['source_id']]
                    entries[r['work_key']].append([r['printed_name'], r['printed_title'], r['capacity'],
                                                   source['url'], source['access'], r['locator'], r['uncertainty']])
                for r in files['sections']:
                    key = r['work_key']
                    slot = roster[key]
                    items = entries[key]
                    if slot['family'] not in families or len(items) != int(r['transcribed_count']):
                        raise ValueError('Roster mismatch at ' + key)
                    sections[slot['family']].append(dict(year=slot['year'], section=slot['section'],
                        entity=r['entity'], basis=r['time_basis'], scope=r['scope'], status=r['completeness'],
                        omissions=r['omissions'], entries=items,
                        sources=[sources[i]['url'] for i in r['source_ids'].split()]))
                if {r['work_key'] for r in files['sections']} != set(roster) or set(entries) != set(roster):
                    raise ValueError('Incomplete roster return')
                continue
            for r in files['claims']:
                key, cid = r['work_key'], r['claim_id']
                if cid in seen or not cid.startswith(packet):
                    raise ValueError('Invalid claim ID in ' + packet)
                seen.add(cid)
                ids = r['observation_ids'].split()
                if any(observations[i]['person_id'] != key for i in ids) and r['disposition'] != 'possible_duplicate':
                    raise ValueError('Person mismatch for ' + cid)
                source = sources[r['source_id']] if r['source_id'] else {}
                if not source and r['disposition'] != 'unresolved':
                    raise ValueError('Missing claim source for ' + cid)
                reason = decision(r, progress[key], source, families, observations)
                reasons[reason or 'Graph evidence'] += 1
                dates = ' · '.join(label + r[k] for k, label in (
                    ('start', 'Start '), ('end', 'End '), ('observation_date', 'Seen '),
                    ('reporting_window', 'Window ')) if r[k])
                evidence = dict(id=cid, access=source.get('access', ''), locator=r['locator'],
                                dates=dates, basis=r['date_semantics'].replace('_', ' '),
                                support=r['support'], limit=r['conflict_or_limit'])
                if reason:
                    reviews[key].append(dict(**evidence, title=r['title'], org=r['entity'] or r['family'],
                                             url=source.get('url', ''), reason=reason))
                    if r['disposition'] in ('correct', 'dispute'):
                        for i in ids:
                            flags[i].append(reason)
                    continue
                additions.append(dict(person_id=key, org_family=r['family'], network_layer=r['layer'],
                    role_title=r['title'], source_url=source['url'], indexed_only='False',
                    guaranteed_start='', possible_end=evidence_date(r), evidence=evidence))
    if progress.keys() != owners.keys() or len(progress) != 1991 or len(seen) != 4770:
        raise ValueError('Incomplete research coverage')
    print('Research decisions', dict(reasons))
    return additions, reviews, sections, flags
