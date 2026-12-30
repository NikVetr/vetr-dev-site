"""Project documented role intervals without publishing individual dates."""
import re
from collections import Counter, defaultdict
from datetime import date
from itertools import combinations, product

FIRST = 2010
ALL = 2027
PAST = re.compile(r'\b(former|previous|retired|past|alumni|alumnus|alumna)\b', re.I)


def supported_days(row):
    """Keep a point on its observation day only. Never bridge separate sightings."""
    if row['indexed_only'] != 'False':
        return None
    start = row['guaranteed_start']
    end = row.get('guaranteed_end', '')
    if not start:
        evidence = row.get('evidence', {})
        if evidence.get('access') != 'direct':
            return None
        seen = re.fullmatch(r'Seen (\d{4}-\d\d-\d\d)', evidence['dates'])
        term = re.fullmatch(r'Start (\d{4}-\d\d-\d\d) · End (\d{4}-\d\d-\d\d)', evidence['dates'])
        if seen:
            start = end = seen[1]
        elif term and 'explicit' in evidence['basis'].lower():
            start, end = term.groups()
        else:
            return None
    if start == end and PAST.search(row['role_title']):
        return None
    if date.fromisoformat(start) > date.fromisoformat(end) or int(end[:4]) >= ALL:
        raise ValueError('Invalid supported interval')
    return start, end


def periods(start, end):
    yield ALL
    yield from range(max(FIRST, int(start[:4])), max(FIRST, int(end[:4])) + 1)


def day_projection(rows, families, layers):
    # Count each person once per roster and organization pair per window.
    # The mask includes only roles participating in an actual overlap.
    people = defaultdict(lambda: defaultdict(list))
    last = [0] * len(families)
    for row in rows:
        interval = supported_days(row)
        if interval:
            org = families[row['org_family']]
            people[row['person_id']][org].append((*interval, 1 << layers.index(row['network_layer'])))
            last[org] = max(last[org], int(interval[1][:4]))
    members = [Counter() for _ in range(FIRST, ALL + 1)]
    pairs = [Counter() for _ in members]
    for affiliations in people.values():
        for org, terms in affiliations.items():
            for year in {y for start, end, _ in terms for y in periods(start, end)}:
                members[year - FIRST][org] += 1
        for a, b in combinations(sorted(affiliations), 2):
            masks = defaultdict(int)
            for (s, t, left), (u, v, right) in product(affiliations[a], affiliations[b]):
                if max(s, u) <= min(t, v):
                    for year in periods(max(s, u), min(t, v)):
                        masks[year] |= left | right
            for year, mask in masks.items():
                pairs[year - FIRST][a, b, mask] += 1
    return dict(last=last, windows=[
        dict(members=sorted(counts.items()), links=[(*key, weight) for key, weight in sorted(edges.items())])
        for counts, edges in zip(members, pairs)
    ])
