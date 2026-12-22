"""Validate the second research round and index its evidence for private inspection."""

import hashlib
import io
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

from followup import csv_rows

REPORTS_SHA256 = '058d9d37073bdd665295fdaa7b4bdc190cb4d308848094261940588b75a0a621'
TABLES = {
    'V': ('findings',), 'R': ('sections', 'entries'), 'G': ('authority', 'policies'),
    'D': ('coverage', 'decisions', 'participation')
}


def unique(rows, field):
    result = {r[field]: r for r in rows}
    if len(result) != len(rows) or '' in result:
        raise ValueError(f'Missing or duplicate {field}')
    return result


def check_coverage(folder, work, tables):
    """Check assigned issues, including endpoints and original roster entries."""
    if 'findings' in tables:
        rows = tables['findings']
        issues = {(r['work_key'], r['issue_id'], r['org_family']) for r in rows}
        claims = {(r['work_key'], r['prior_claim_id']) for r in rows}
        claims.update((r['work_key'], r['issue_id']) for r in rows)
        if any((k, claim) not in claims for k, task in work.items() for claim in task['claims_to_review'].split()):
            raise ValueError('Missing claim review')
        pairs = folder / 'pair_targets.csv'
        if pairs.exists() and any((p['work_key'], p['issue_id'], p[end]) not in issues
                                  for p in csv_rows(pairs.read_bytes()) for end in ('org_a', 'org_b')):
            raise ValueError('Incomplete pair review')
    if 'entries' in tables:
        entries = {(r['work_key'], r['entry_number']) for r in tables['entries']}
        if len(entries) != len(tables['entries']) or any(
            (r['work_key'], r['entry_number']) not in entries
            for r in csv_rows((folder / 'prior_entries.csv').read_bytes())
        ):
            raise ValueError('Invalid roster reconciliation')


def import_reports(archive: Path, dispatch: Path, people, families, observations, flags):
    """Keep decisions in context. A 'retain' can refer to a proposed correction."""
    if hashlib.sha256(archive.read_bytes()).hexdigest() != REPORTS_SHA256:
        raise ValueError('Expected the reviewed December reports.zip')
    owners = unique(csv_rows((dispatch / 'ownership.csv').read_bytes()), 'work_key')
    packets = sorted({r['packet'] for r in owners.values()})
    if len(owners) != 709 or len(packets) != 11:
        raise ValueError('Incomplete second-round assignment list')
    sources, items = {}, []
    by_org, by_person = defaultdict(list), defaultdict(list)
    totals = Counter()
    with ZipFile(archive) as bundle:
        for code in packets:
            folder = dispatch / 'assignments' / code
            work = unique(csv_rows((folder / 'WORKLIST.csv').read_bytes()), 'work_key')
            if set(work) != {k for k, v in owners.items() if v['packet'] == code}:
                raise ValueError(f'Assignment mismatch in {code}')
            with ZipFile(io.BytesIO(bundle.read(code + '.zip'))) as packet:
                tables = {t: csv_rows(packet.read('templates/' + t + '.csv'))
                          for t in ('sources', 'progress', *TABLES[code[0]])}
            progress = unique(tables.pop('progress'), 'work_key')
            refs = unique(tables.pop('sources'), 'source_id')
            if progress.keys() != work.keys() or refs.keys() & sources.keys():
                raise ValueError(f'Invalid progress or citation IDs in {code}')
            sources.update(refs)
            check_coverage(folder, work, tables)
            events = unique(tables.get('decisions', []), 'event_id')
            for table, rows in tables.items():
                totals[table] += len(rows)
                for row in rows:
                    key = row['work_key']
                    task = work[key]
                    cited = row['source_ids'].split()
                    if not cited or not set(cited) <= refs.keys():
                        raise ValueError(f'Invalid citation in {code}/{table}')
                    index = len(items)
                    status = progress[key]['status']
                    if table == 'findings':
                        person = people[key]
                        by_person[person].append(index)
                        family = row['org_family']
                        if family in families:
                            by_org[families[family]].append(index)
                        for oid in row['observation_id'].split():
                            # Duplicate reviews can deliberately cite the other identity.
                            if observations[oid] != key:
                                if row['decision'] != 'duplicate_candidate':
                                    raise ValueError(f'Person mismatch in {code}')
                                continue
                            if row['decision'] != 'retain':
                                flags.setdefault(oid, []).append('Review · ' + row['decision'].replace('_', ' '))
                        items.append(dict(row, table=table, packet=code, status=status, person=str(person)))
                    else:
                        family = task['family']
                        orgs = {families[family]}
                        if table in ('decisions', 'participation'):
                            decision = events[row['event_id']]
                            if decision['work_key'] != key:
                                raise ValueError('Participant and grant periods differ')
                            orgs.add(families[decision['recipient_family']])
                        for org in orgs:
                            by_org[org].append(index)
                        items.append(dict(row, table=table, packet=code, status=status, family=family,
                                          year=task['year'], section=task.get('section', '')))
    print('Private evidence', dict(totals), len(sources), 'source records')
    return dict(items=items, sources=sources, orgs=by_org, people=by_person)
