import argparse
from collections import Counter, defaultdict
from contextlib import closing, contextmanager
from datetime import date, datetime, time, timedelta, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import sqlite3
import stat


EVENT_PREFIX = '[EVENT] '
EVENT_NAME = re.compile(r'[a-z][a-z0-9_]{0,63}')
EVENT_ID = re.compile(r'evt_[a-z0-9]+_[a-z0-9]+_[a-z0-9]+')
APP_VERSION = re.compile(r'[0-9]{1,8}(?:\.[0-9]{1,8}){2}')
ENVIRONMENTS = ('develop', 'trial', 'release', 'unknown')
SHARE_EVENTS = ('share_intent', 'shared_plan_open', 'plan_effective_use')
USAGE_EVENTS = ('entry_open', 'page_view', 'plan_effective_use')
EFFECTIVE_ACTIONS = ('calculate', 'use_plan', 'copy_result', 'save_plan', 'reuse_plan')
SCENE_KEYS = ('clouds', 'sunset', 'stars', 'traffic', 'crowd', 'plants')
CHANNEL_CAMPAIGNS = {
    'tutorial': ('sunset', 'clouds', 'stars'),
    'photo_club': ('sunset_walk', 'sunset_walk_01', 'sunset_walk_02'),
}
UNKNOWN_SOURCE = ('unknown', 'unknown')
COST_FIELDS = {'materialMinutes': 'material_minutes', 'activityMinutes': 'activity_minutes',
               'directCostFen': 'direct_cost_fen'}
SHARE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000
SHANGHAI = timezone(timedelta(hours=8))
LEGACY_FIELDS = ('timestamp', 'level', 'url', 'traceid', 'event', 'sessionId',
                 'page', 'appVersion', 'payload')


def parse_date(value):
    if not isinstance(value, str) or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value):
        raise ValueError('日期须为 YYYY-MM-DD')
    return date.fromisoformat(value)


def parse_json(line):
    def reject_constant(_):
        raise ValueError('无效 JSON 数值')

    value = json.loads(line.decode('utf-8') if isinstance(line, bytes) else line,
                       parse_constant=reject_constant)
    if not isinstance(value, dict):
        raise ValueError('JSON 须为对象')
    return value


def event_from_row(row):
    if 'message' not in row:
        return row
    message = row['message']
    if not isinstance(message, str):
        raise ValueError('无效日志消息')
    if message.startswith(EVENT_PREFIX):
        return parse_json(message[len(EVENT_PREFIX):])
    if row.get('marker') == 'EVENT' or message.startswith('[EVENT]'):
        raise ValueError('无效事件消息')
    return None


def digest(key):
    canonical = json.dumps(key, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(canonical.encode('ascii')).hexdigest()


def event_key(row, event, event_date, version):
    if version == 1:
        event_id = event.get('eventId')
        if not isinstance(event_id, str) or len(event_id) > 48 or not EVENT_ID.fullmatch(event_id):
            raise ValueError('无效新版事件 ID')
        return digest(event_id)
    if 'eventId' in event:
        raise ValueError('事件 ID 缺少版本')
    # Match the old warehouse projection so both exports share the same legacy key.
    projection = {field: row.get(field) for field in LEGACY_FIELDS[:4]}
    projection.update({field: event.get(field) for field in LEGACY_FIELDS[4:]})
    return digest([event_date, projection])


def read_rows(path, counts, checksum=None):
    with path.open('rb') as source:
        for line in source:
            if checksum is not None:
                checksum.update(line)
            if not line.strip():
                continue
            try:
                yield parse_json(line)
            except (ValueError, RecursionError):
                counts['badLines'] += 1


@contextmanager
def event_rows(path, counts, start, end, monitor_sqlite):
    if not monitor_sqlite:
        yield read_rows(path, counts)
        return
    with closing(sqlite3.connect(path.resolve().as_uri() + '?mode=ro', uri=True)) as source:
        source.row_factory = sqlite3.Row
        rows = source.execute('''SELECT report_date, timestamp, level, url, traceid,
            marker, message, openid FROM realtime_log_messages
            WHERE report_date BETWEEN ? AND ? ORDER BY report_date, message_id''',
                              (start.isoformat(), end.isoformat()))
        yield map(dict, rows)


def identity_digest(key, value):
    if (not isinstance(value, str) or not 1 <= len(value) <= 256 or
            any(not ('!' <= char <= '~') for char in value)):
        return None
    return hmac.digest(key, b'growth-log-identity-v1\0' + value.encode('ascii'), 'sha256')


def save_identity(db, version, key, day, subject):
    # D05 keeps the first event date. A replay on another date cannot change its identity.
    db.execute('''INSERT INTO event_identities (event_version, event_key, subject_digest)
        SELECT event_version, event_key, ? FROM events
        WHERE event_version = ? AND event_key = ? AND report_date = ?
        ON CONFLICT(event_version, event_key) DO UPDATE SET subject_digest = NULL
        WHERE event_identities.subject_digest IS NOT excluded.subject_digest''',
               (subject, version, key, day))


def import_events(db, rows, counts, start, end, identity_key):
    unsupported = Counter()
    for row in rows:
        try:
            event_date = parse_date(row.get('report_date'))
            if not start <= event_date <= end:
                counts['outsideWindow'] += 1
                continue
            event = event_from_row(row)
            if event is None:
                counts['otherLogs'] += 1
                continue
            name = event.get('event')
            version = event.get('eventVersion', 0)
            if (not isinstance(name, str) or not EVENT_NAME.fullmatch(name) or
                    type(version) is not int or version < 0 or
                    (version == 0 and 'eventVersion' in event)):
                raise ValueError('无效事件标头')
            if version > 1:
                unsupported[str(version)] += 1
                continue
            day = event_date.isoformat()
            key = event_key(row, event, day, version)
        except (ValueError, RecursionError):
            counts['badLines'] += 1
            continue

        app_version = event.get('appVersion')
        if not isinstance(app_version, str) or not APP_VERSION.fullmatch(app_version):
            app_version = None
        environment = event.get('environment')
        if environment not in ENVIRONMENTS or version == 0:
            environment = None
        cursor = db.execute('''INSERT INTO events VALUES (?, ?, ?, ?, ?, ?)
                               ON CONFLICT(event_version, event_key) DO NOTHING''',
                            (version, key, day, name, app_version, environment))
        counts['inserted' if cursor.rowcount else 'duplicates'] += 1
        if identity_key is not None:
            subject = identity_digest(identity_key, row.get('openid'))
            if subject is not None:
                save_identity(db, version, key, day, subject)
    return {**counts, 'unsupportedVersions': dict(unsupported)}


def import_runs(db, path, start, end):
    counts = Counter(badLines=0)
    if path is None:
        return counts['badLines']
    for row in read_rows(path, counts):
        try:
            day = parse_date(row.get('report_date'))
            total = row['realtime_log_total']
            if total is not None and (type(total) is not int or total < 0):
                raise ValueError('无效日志计数')
        except (KeyError, ValueError):
            counts['badLines'] += 1
            continue
        # Missing collection data cannot erase a known successful run.
        if start <= day <= end and total is not None:
            db.execute('''INSERT INTO collection_days VALUES (?, ?)
                          ON CONFLICT(report_date) DO UPDATE SET has_logs = excluded.has_logs''',
                       (day.isoformat(), int(total > 0)))
    return counts['badLines']


def build_report(db, start, end):
    bounds = (start.isoformat(), end.isoformat())
    version_counts = {'legacy': 0, '1': 0}
    days_with_events = set()
    totals_by_day = Counter()
    covered_by_day = Counter()
    for day, version, count, covered in db.execute('''SELECT report_date, events.event_version,
            COUNT(*), COUNT(subject_digest) FROM events
            LEFT JOIN event_identities USING (event_version, event_key)
            WHERE report_date BETWEEN ? AND ? GROUP BY report_date, events.event_version''', bounds):
        days_with_events.add(day)
        version_counts['legacy' if version == 0 else str(version)] += count
        totals_by_day[day] += count
        covered_by_day[day] += covered
    collection = dict(db.execute('SELECT * FROM collection_days WHERE report_date BETWEEN ? AND ?', bounds))
    dates = [(start + timedelta(days=offset)).isoformat() for offset in range((end - start).days + 1)]
    return {
        'startDate': bounds[0], 'endDate': bounds[1], 'timezone': 'Asia/Shanghai',
        'missingDates': [day for day in dates if day not in collection and day not in days_with_events],
        'zeroLogDates': [day for day in dates if collection.get(day) == 0 and day not in days_with_events],
        'eventOnlyDates': sorted(days_with_events.difference(collection)),
        'eventCount': sum(version_counts.values()),
        'eventVersions': version_counts,
        'identityCoverage': {
            **coverage(sum(totals_by_day.values()), sum(covered_by_day.values())),
            'byDate': {day: coverage(totals_by_day[day], covered_by_day[day]) for day in dates},
        },
    }


def coverage(total, covered):
    status = 'unavailable'
    if covered:
        status = 'complete' if covered == total else 'partial'
    return {'eventCount': total, 'withDigest': covered, 'withoutDigest': total - covered,
            'ratio': covered / total if total else None, 'status': status}


def day_start_ms(day):
    return int(datetime.combine(day, time.min, SHANGHAI).timestamp()) * 1000


def runtime_id(value, prefix):
    return (isinstance(value, str) and len(value) <= 48 and
            re.fullmatch(prefix + r'_[a-z0-9]+_[a-z0-9]+_[a-z0-9]+', value) is not None)


def read_share_events(path, db, end, environment, counts):
    subjects = {key: (day, name, subject) for key, day, name, subject in db.execute('''
        SELECT event_key, report_date, event, subject_digest FROM events
        LEFT JOIN event_identities USING (event_version, event_key)
        WHERE event_version = 1 AND environment = ? AND report_date <= ?
        AND event IN (?, ?, ?)''', (environment, end.isoformat(), *SHARE_EVENTS))}
    events = {}
    conflicts = set()
    for row in read_rows(path, counts):
        try:
            day = parse_date(row.get('report_date'))
            if day > end:
                continue
            event = event_from_row(row)
            if event is None or event.get('event') not in SHARE_EVENTS:
                continue
            if event.get('environment') != environment:
                continue
            if type(event.get('eventVersion')) is not int or event['eventVersion'] != 1:
                raise ValueError('无效分享事件版本')
            key = event_key(row, event, day.isoformat(), 1)
            match = subjects.get(key)
            if match and match[0] != day.isoformat():
                # The importer keeps the original day for an event replayed in another daily export.
                counts['duplicates'] += 1
                continue
            occurred = event.get('ts')
            if (type(occurred) is not int or
                    not day_start_ms(day) <= occurred < day_start_ms(day + timedelta(days=1))):
                raise ValueError('事件时间与统计日不符')
            name = event['event']
            payload = event.get('payload')
            if not isinstance(payload, dict) or not runtime_id(payload.get('planId'), 'plan'):
                raise ValueError('无效分享方案 ID')
            batch = payload.get('shareBatch') if name != 'plan_effective_use' else None
            if name != 'plan_effective_use' and not runtime_id(batch, 'share'):
                raise ValueError('无效分享批次')
            if name == 'plan_effective_use' and payload.get('action') not in EFFECTIVE_ACTIONS:
                raise ValueError('无效方案使用动作')
        except (ValueError, RecursionError):
            counts['badLines'] += 1
            continue
        subject = match[2] if match and match[:2] == (day.isoformat(), name) else None
        record = (occurred, name, subject, payload['planId'], batch)
        if key in events:
            counts['duplicates'] += 1
            if events[key] != record:
                conflicts.add(key)
        else:
            events[key] = record
    counts['conflictingEventIds'] = len(conflicts)
    counts['missingImportedEvents'] = len(subjects.keys() - events.keys())
    return [record for key, record in events.items() if key not in conflicts]


def report_missing_days(path, start, end, event_days, counts, message_days=None, checksum=None):
    complete = set()
    incomplete = set()
    for row in read_rows(path, counts, checksum):
        try:
            day = parse_date(row.get('report_date'))
        except ValueError:
            counts['badLines'] += 1
            continue
        if start <= day <= end:
            total = row.get('realtime_log_total')
            # One monitor log entry can contain several structured messages.
            if (row.get('status') == 'complete' and type(total) is int and
                    ((total > 0 and (message_days is None or day in message_days)) or
                     (total == 0 and day not in event_days))):
                complete.add(day)
            else:
                incomplete.add(day)
    covered = complete - incomplete
    dates = (start + timedelta(days=offset) for offset in range((end - start).days + 1))
    return [day.isoformat() for day in dates if day not in covered]


def attribute_share_uses(events, start_ms, cutoff_ms):
    senders = defaultdict(set)
    first_intents = {}
    for occurred, name, subject, plan, batch in events:
        if name == 'share_intent':
            senders[batch].add((subject, plan))
            first_intents[batch] = min(occurred, first_intents.get(batch, occurred))

    eligible_senders = {batch: next(iter(owners))[0] for batch, owners in senders.items() if len(owners) == 1}
    first_opens = {}
    latest_opens = defaultdict(dict)
    converted = set()
    stats = Counter(selfOpens=0, unmatchedOpens=0, unresolvedOpens=0, repeatOpens=0)
    # At equal millisecond precision, a recorded open can precede a use.
    for occurred, name, subject, plan, batch in sorted(events, key=lambda event: (event[0], event[1] == 'plan_effective_use')):
        if name == 'shared_plan_open':
            if batch not in senders or occurred < first_intents[batch]:
                stats['unmatchedOpens'] += 1
            elif subject is None or eligible_senders.get(batch) is None:
                stats['unresolvedOpens'] += 1
            elif eligible_senders[batch] == subject:
                stats['selfOpens'] += 1
            else:
                pair = (subject, batch)
                if pair in first_opens:
                    stats['repeatOpens'] += 1
                first_opens.setdefault(pair, occurred)
                latest_opens[(subject, plan)][batch] = occurred
        elif name == 'plan_effective_use' and subject is not None:
            matches = [(opened, candidate) for candidate, opened in latest_opens.get((subject, plan), {}).items()
                       if occurred <= first_opens[(subject, candidate)] + SHARE_WINDOW_MS]
            if matches:
                _, candidate = max(matches)
                converted.add((subject, candidate))

    cohort = {pair for pair, opened in first_opens.items() if start_ms <= opened < cutoff_ms}
    mature = {pair for pair in cohort if first_opens[pair] + SHARE_WINDOW_MS < cutoff_ms}
    observed = {
        'recipientBatchPairs': len(cohort),
        'openedBatches': len({batch for _, batch in cohort}),
        'pendingPairs': len(cohort - mature),
        'maturePairs': len(mature),
        'matureConvertedPairs': len(mature & converted),
    }
    return observed, dict(stats)


def run_share_report(args, start, end):
    if args.runs is None or args.environment is None or args.monitor_sqlite:
        raise ValueError('分享报表需要脱敏事件 JSONL、D06 分析库、--runs 和 --environment')
    event_counts = Counter(badLines=0, duplicates=0)
    run_counts = Counter(badLines=0)
    with closing(sqlite3.connect(args.database.resolve().as_uri() + '?mode=ro', uri=True)) as db:
        events = read_share_events(args.input, db, end, args.environment, event_counts)
    event_days = {datetime.fromtimestamp(event[0] // 1000, SHANGHAI).date() for event in events}
    missing = report_missing_days(args.runs, start, end, event_days, run_counts)
    identity = coverage(len(events), sum(event[2] is not None for event in events))
    observed = diagnostics = None
    if args.verified_identity and identity['withDigest']:
        observed, diagnostics = attribute_share_uses(events, day_start_ms(start), day_start_ms(end + timedelta(days=1)))
    if not args.verified_identity or not identity['withDigest']:
        status = 'identity_unavailable'
    elif (missing or identity['status'] != 'complete' or event_counts['badLines'] or
          event_counts['conflictingEventIds'] or event_counts['missingImportedEvents'] or
          run_counts['badLines'] or diagnostics['unresolvedOpens'] or diagnostics['unmatchedOpens']):
        status = 'incomplete'
    elif not observed['maturePairs']:
        status = 'awaiting_maturity'
    else:
        status = 'ready'
    return {
        'cohortStartDate': start.isoformat(), 'settledThrough': end.isoformat(),
        'timezone': 'Asia/Shanghai', 'environment': args.environment, 'windowHours': 168,
        'status': status, 'missingCollectionDates': missing, 'identityCoverage': identity,
        'events': dict(event_counts), 'badRunLines': run_counts['badLines'],
        'observed': observed, 'diagnostics': diagnostics,
        'conversionRate': observed['matureConvertedPairs'] / observed['maturePairs'] if status == 'ready' else None,
    }


def usage_dimensions(name, app_version, payload):
    source = payload.get('currentSource') if name == 'entry_open' else None
    source = source if isinstance(source, dict) else {}
    channel, campaign = source.get('channel'), source.get('campaign')
    if not isinstance(channel, str) or channel not in CHANNEL_CAMPAIGNS:
        channel = 'unknown'
    if campaign not in CHANNEL_CAMPAIGNS.get(channel, ()):
        campaign = None
    scene = payload.get('sceneKey')
    return (channel, campaign or 'unknown', app_version or 'unknown',
            scene if scene in SCENE_KEYS else 'unknown')


def read_usage_events(path, db, history_start, end, environment, counts, checksum=None):
    first_day = history_start.isoformat()
    imported = {key: (day, name, version, subject) for key, day, name, version, subject in db.execute('''
        SELECT event_key, report_date, event, app_version, subject_digest FROM events
        LEFT JOIN event_identities USING (event_version, event_key)
        WHERE event_version = 1 AND environment = ? AND report_date <= ? AND event IN (?, ?, ?)
        ''', (environment, end.isoformat(), *USAGE_EVENTS))}
    counts['unscopedImportedEvents'], = db.execute('''SELECT COUNT(*) FROM events
        WHERE report_date BETWEEN ? AND ? AND event IN (?, ?, ?)
        AND (event_version != 1 OR environment IS NULL OR environment = 'unknown')''',
                                                  (first_day, end.isoformat(), *USAGE_EVENTS)).fetchone()
    expected = {key for key, match in imported.items() if match[0] >= first_day}
    events = {}
    conflicts = set()
    message_days = set()
    for row in read_rows(path, counts, checksum):
        try:
            day = parse_date(row.get('report_date'))
            if not history_start <= day <= end:
                continue
            message_days.add(day)
            event = event_from_row(row)
            if event is None or event.get('event') not in USAGE_EVENTS:
                continue
            event_environment = event.get('environment')
            if event_environment in ENVIRONMENTS[:3] and event_environment != environment:
                continue
            if event_environment != environment or type(event.get('eventVersion')) is not int or event['eventVersion'] != 1:
                raise ValueError('无法确认回访事件环境或版本')
            key = event_key(row, event, day.isoformat(), 1)
            match = imported.get(key)
            if match and match[0] != day.isoformat():
                counts['duplicates'] += 1
                continue
            occurred = event.get('ts')
            if type(occurred) is not int or not day_start_ms(day) <= occurred < day_start_ms(day + timedelta(days=1)):
                raise ValueError('事件时间与统计日不符')
            name = event['event']
            payload = event.get('payload')
            if not isinstance(payload, dict):
                raise ValueError('无效回访事件参数')
            if name == 'plan_effective_use' and (not runtime_id(payload.get('planId'), 'plan') or
                                                 payload.get('action') not in EFFECTIVE_ACTIONS):
                raise ValueError('无效方案使用动作')
            version = event.get('appVersion')
            version = version if isinstance(version, str) and APP_VERSION.fullmatch(version) else None
            fingerprint = digest(event)
        except (ValueError, RecursionError):
            counts['badLines'] += 1
            continue
        matches_import = match and match[:3] == (day.isoformat(), name, version)
        subject = match[3] if matches_import else None
        action = payload.get('action') if name == 'plan_effective_use' else None
        record = (day, occurred, name, subject, usage_dimensions(name, version, payload), action)
        if key in events:
            counts['duplicates'] += 1
            if events[key][0] != fingerprint:
                conflicts.add(key)
        else:
            events[key] = fingerprint, record
            if not matches_import:
                counts['unmatchedExportEvents'] += 1
    counts['conflictingEventIds'] = len(conflicts)
    counts['missingImportedEvents'] = len(expected - events.keys())
    events = [record for key, (_, record) in sorted(events.items()) if key not in conflicts]
    # A zero-log run also needs to agree with any metrics events known to the database.
    event_days = message_days | {parse_date(imported[key][0]) for key in expected}
    return events, event_days, message_days


def first_visit_totals(visitors, users):
    return {'visitors': visitors, 'firstEffectiveUsers': users, 'rate': users / visitors if visitors else None}


def ordered_usage_events(events):
    order = {name: index for index, name in enumerate(USAGE_EVENTS)}
    return sorted(events, key=lambda row: (row[1], order[row[2]]))


def summarize_usage(events, start, end):
    first_visit = {}
    first_use = {}
    next_visit = {}
    next_use = {}
    active = defaultdict(set)
    for day, _, name, subject, dimensions, _ in ordered_usage_events(events):
        first_visit.setdefault(subject, (day, dimensions))
        if subject in first_use and first_use[subject] < day:
            next_visit.setdefault(subject, day)
        if name == 'plan_effective_use':
            first_use.setdefault(subject, day)
            if first_use[subject] < day:
                next_use.setdefault(subject, day)
            active[day].add(subject)

    visitors = defaultdict(Counter)
    activated = defaultdict(Counter)
    for subject, (day, dimensions) in first_visit.items():
        if day >= start:
            visitors[day][dimensions] += 1
            activated[day][dimensions] += int(first_use.get(subject) == day)
    cohorts = defaultdict(list)
    for subject, day in first_use.items():
        if day >= start:
            cohorts[day].append(subject)

    daily = {}
    dimensions = ('channel', 'campaign', 'appVersion', 'sceneKey')
    for offset in range((end - start).days + 1):
        day = start + timedelta(days=offset)
        first_count = len(cohorts.get(day, ()))
        daily[day.isoformat()] = {
            'effectiveDau': len(active[day]),
            'firstEffectiveUsers': first_count,
            'returningEffectiveUsers': len(active[day]) - first_count,
            'firstVisit': first_visit_totals(sum(visitors[day].values()), sum(activated[day].values())),
            'firstVisitBreakdown': [
                {**dict(zip(dimensions, group)), **first_visit_totals(count, activated[day][group])}
                for group, count in sorted(visitors[day].items())
            ],
        }

    retention = {}
    after_settlement = end + timedelta(days=1)
    for days in (7, 28):
        by_date = {}
        mature = pending = returned = returned_effectively = 0
        for day, subjects in sorted(cohorts.items()):
            if (end - day).days < days:
                pending += len(subjects)
                by_date[day.isoformat()] = {'status': 'awaiting_maturity', 'users': len(subjects),
                                           'returnedUsers': None, 'effectiveReturnUsers': None}
                continue
            deadline = day + timedelta(days=days)
            visits = sum(next_visit.get(subject, after_settlement) <= deadline for subject in subjects)
            uses = sum(next_use.get(subject, after_settlement) <= deadline for subject in subjects)
            mature += len(subjects)
            returned += visits
            returned_effectively += uses
            by_date[day.isoformat()] = {'status': 'ready', 'users': len(subjects),
                                       'returnedUsers': visits, 'effectiveReturnUsers': uses}
        retention[str(days)] = {
            'status': 'ready' if mature else 'awaiting_maturity' if pending else 'no_cohort',
            'matureUsers': mature, 'pendingUsers': pending,
            'returnedUsers': returned, 'effectiveReturnUsers': returned_effectively,
            'returnRate': returned / mature if mature else None,
            'effectiveReturnRate': returned_effectively / mature if mature else None,
            'byFirstEffectiveDate': by_date,
        }
    return daily, retention


def load_usage_report(args, start, end, checksums=None):
    if args.runs is None or args.environment is None or args.history_start is None or args.monitor_sqlite:
        raise ValueError('报表需要脱敏事件 JSONL、D06 分析库、--runs、--environment 和 --history-start')
    history_start = parse_date(args.history_start)
    if history_start > start:
        raise ValueError('历史起始日须早于或等于报表起始日')
    event_counts = Counter(badLines=0, duplicates=0, unmatchedExportEvents=0)
    run_counts = Counter(badLines=0)
    checksums = checksums or {}
    with closing(sqlite3.connect(args.database.resolve().as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('BEGIN')
        events, event_days, message_days = read_usage_events(
            args.input, db, history_start, end, args.environment, event_counts, checksums.get('messages'))
    missing = report_missing_days(args.runs, history_start, end, event_days, run_counts, message_days, checksums.get('runs'))
    identity = coverage(len(events), sum(isinstance(event[3], bytes) and len(event[3]) == 32 for event in events))
    if not args.verified_identity or (events and not identity['withDigest']):
        status = 'identity_unavailable'
    elif (missing or identity['withoutDigest'] or event_counts['badLines'] or event_counts['conflictingEventIds'] or
          event_counts['missingImportedEvents'] or event_counts['unscopedImportedEvents'] or run_counts['badLines']):
        status = 'incomplete'
    else:
        status = 'ready'
    return events, {
        'historyStartDate': history_start.isoformat(), 'startDate': start.isoformat(), 'settledThrough': end.isoformat(),
        'timezone': 'Asia/Shanghai', 'environment': args.environment, 'status': status,
        'missingCollectionDates': missing, 'identityCoverage': identity,
        'events': dict(event_counts), 'badRunLines': run_counts['badLines'],
    }


def run_usage_report(args, start, end):
    events, report = load_usage_report(args, start, end)
    daily, retention = summarize_usage(events, start, end) if report['status'] == 'ready' else (None, None)
    return {**report, 'daily': daily, 'retention': retention}


def read_weekly_costs(path, start, counts, checksum):
    counts['conflictingGroups'] = 0
    if path is None:
        return {}
    variants = defaultdict(set)
    for row in read_rows(path, counts, checksum):
        try:
            if parse_date(row.get('week_start')) != start:
                continue
            channel, campaign = row.get('channel'), row.get('campaign')
            if not isinstance(channel, str) or campaign not in CHANNEL_CAMPAIGNS.get(channel, ()):
                raise ValueError('无效渠道活动')
            values = tuple(row.get(key) for key in COST_FIELDS.values())
            if any(value is not None and (type(value) is not int or not 0 <= value < 2**53) for value in values):
                raise ValueError('工时和费用须为非负整数')
        except ValueError:
            counts['badLines'] += 1
            continue
        entries = variants[channel, campaign]
        if values in entries:
            counts['duplicates'] += 1
        entries.add(values)
    costs = {}
    for source, entries in variants.items():
        if len(entries) == 1:
            costs[source] = dict(zip(COST_FIELDS, next(iter(entries))))
        else:
            counts['conflictingGroups'] += 1
            costs[source] = None
    return costs


def followup_totals(cohort, end, days, outcome):
    mature = pending = converted = 0
    for first, next_day in cohort:
        if (end - first).days < days:
            pending += 1
            continue
        mature += 1
        converted += int(next_day is not None and 1 <= (next_day - first).days <= days)
    return {
        'status': 'ready' if mature else 'awaiting_maturity' if pending else 'no_cohort',
        'matureUsers': mature, 'pendingUsers': pending,
        outcome: converted, 'rate': converted / mature if mature else None,
    }


def weekly_cohorts(events, start, week_end):
    users = defaultdict(list)
    for event in ordered_usage_events(events):
        users[event[3]].append(event)

    saves = defaultdict(list)
    channels = defaultdict(list)
    for activity in users.values():
        first_day, _, _, _, first_source, _ = activity[0]
        if start <= first_day <= week_end:
            channel, campaign = first_source[:2]
            source = (channel, campaign) if campaign != 'unknown' else UNKNOWN_SOURCE
            activated = any(day == first_day and name == 'plan_effective_use' for day, _, name, _, _, _ in activity)
            returned = next((event[0] for event in activity if event[0] > first_day), None)
            channels[source].append((first_day, activated, returned))

        first_save = next((event[0] for event in activity if event[5] == 'save_plan'), None)
        if first_save is not None and start <= first_save <= week_end:
            reused = next((event[0] for event in activity if event[5] == 'reuse_plan' and event[0] > first_save), None)
            saves[first_save].append((first_save, reused))
    return saves, channels


def channel_totals(visits, end):
    activated = [(day, returned) for day, effective, returned in visits if effective]
    return {
        **first_visit_totals(len(visits), len(activated)),
        'retention': {str(days): followup_totals(activated, end, days, 'returnedUsers') for days in (7, 28)},
    }


def source_coverage(unknown, total):
    return {'unknownUsers': unknown, 'totalUsers': total, 'unknownRatio': unknown / total if total else None,
            'knownRatio': (total - unknown) / total if total else None}


def weekly_cost_totals(source, costs, metrics, bad_lines):
    values = costs.get(source) or dict.fromkeys(COST_FIELDS)
    missing = [field for field, value in values.items() if value is None]
    status = 'complete'
    if source == UNKNOWN_SOURCE:
        status = 'unattributed'
    elif source in costs and costs[source] is None:
        status = 'conflict'
    elif missing:
        status = 'partial' if len(missing) < len(COST_FIELDS) else 'missing'
    fee = values['directCostFen']
    return {
        **values, 'status': status, 'missingFields': missing,
        **{name: fee / metrics[field] if fee is not None and not bad_lines and metrics and metrics[field] else None
           for name, field in (('directCostFenPerFirstObservedUser', 'visitors'),
                               ('directCostFenPerFirstEffectiveUser', 'firstEffectiveUsers'))},
    }


def run_weekly_report(args, start, end):
    if (end - start).days < 6:
        raise ValueError('周报结算日须覆盖起始日起的 7 个自然日')
    week_end = start + timedelta(days=6)
    checksums = {source: hashlib.sha256() for source in ('messages', 'runs')}
    if args.costs is not None:
        checksums['costs'] = hashlib.sha256()
    events, report = load_usage_report(args, start, end, checksums)
    cost_counts = Counter(badLines=0, duplicates=0)
    costs = read_weekly_costs(args.costs, start, cost_counts, checksums.get('costs'))
    groups = set(costs)
    reuse = attribution = None
    channel_metrics = {}
    if report['status'] == 'ready':
        saves, channels = weekly_cohorts(events, start, week_end)
        reuse = {
            **followup_totals((row for cohort in saves.values() for row in cohort), end, 28, 'reusedUsers'),
            'byFirstSaveDate': {day.isoformat(): followup_totals(cohort, end, 28, 'reusedUsers')
                                for day, cohort in sorted(saves.items())},
        }
        groups.update(channels)
        channel_metrics = {source: channel_totals(channels[source], end) for source in groups}
        attribution = {field: source_coverage(channel_metrics.get(UNKNOWN_SOURCE, {}).get(metric, 0),
                                              sum(group[metric] for group in channel_metrics.values()))
                       for field, metric in (('firstObserved', 'visitors'), ('firstEffective', 'firstEffectiveUsers'))}
    breakdown = []
    for source in sorted(groups):
        metrics = channel_metrics.get(source)
        breakdown.append({'channel': source[0], 'campaign': source[1], 'acquisition': metrics,
                          'costs': weekly_cost_totals(source, costs, metrics, cost_counts['badLines'])})
    cost_status = 'complete'
    if args.costs is None:
        cost_status = 'not_provided'
    elif cost_counts['badLines'] or any(row['costs']['status'] in ('conflict', 'partial', 'missing')
                                       for row in breakdown):
        cost_status = 'incomplete'
    elif report['status'] != 'ready':
        cost_status = 'coverage_unknown'
    return {
        **report, 'weekEndDate': week_end.isoformat(), 'planReuse': reuse,
        'attribution': attribution, 'channels': breakdown,
        'costCoverage': {'status': cost_status, 'currency': 'CNY', **cost_counts},
        'sampleSha256': {source: checksum.hexdigest() for source, checksum in checksums.items()},
    }


def load_identity_key():
    value = os.environ.get('GROWTH_IDENTITY_KEY', '')
    if not re.fullmatch(r'[0-9a-fA-F]{64}', value):
        raise ValueError('身份导入需要通过 GROWTH_IDENTITY_KEY 提供 32 字节十六进制密钥')
    return bytes.fromhex(value)


def init_identity_tables(db, key):
    db.execute('''CREATE TABLE IF NOT EXISTS event_identities (
        event_version INTEGER NOT NULL, event_key TEXT NOT NULL, subject_digest BLOB,
        PRIMARY KEY (event_version, event_key))''')
    if key is None:
        return
    db.execute('''CREATE TABLE IF NOT EXISTS identity_key_check (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1), verifier BLOB NOT NULL)''')
    verifier = hmac.digest(key, b'growth-log-identity-key-check-v1', 'sha256')
    db.execute('INSERT OR IGNORE INTO identity_key_check VALUES (1, ?)', (verifier,))
    stored, = db.execute('SELECT verifier FROM identity_key_check WHERE singleton = 1').fetchone()
    if not hmac.compare_digest(stored, verifier):
        raise ValueError('身份密钥与该 SQLite 库不匹配，请使用原密钥或新的输出库')


def prepare_database(path, identity_key):
    try:
        os.close(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600))
    except FileExistsError:
        if identity_key is not None:
            info = path.stat()
            if (not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077 or
                    info.st_uid != os.geteuid()):
                raise ValueError('身份输出须为当前用户所有且仅当前用户可访问的 SQLite 文件')


def run(args, start, end):
    db_path = args.database.resolve()
    for source in (args.input, args.runs):
        if source is not None and (source.resolve() == db_path or
                                  (db_path.exists() and source.samefile(db_path))):
            raise ValueError('SQLite 输出与输入文件须使用不同路径')
    identity_key = load_identity_key() if args.monitor_sqlite else None
    prepare_database(db_path, identity_key)
    with closing(sqlite3.connect(db_path)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('''CREATE TABLE IF NOT EXISTS events (
            event_version INTEGER NOT NULL, event_key TEXT NOT NULL, report_date TEXT NOT NULL,
            event TEXT NOT NULL, app_version TEXT, environment TEXT,
            PRIMARY KEY (event_version, event_key))''')
        db.execute('CREATE INDEX IF NOT EXISTS events_by_date ON events (report_date, event_version)')
        db.execute('''CREATE TABLE IF NOT EXISTS collection_days (
            report_date TEXT PRIMARY KEY NOT NULL, has_logs INTEGER NOT NULL)''')
        init_identity_tables(db, identity_key)
        counts = Counter(inserted=0, duplicates=0, badLines=0, otherLogs=0, outsideWindow=0)
        with event_rows(args.input, counts, start, end, args.monitor_sqlite) as rows:
            stats = import_events(db, rows, counts, start, end, identity_key)
        stats['badRunLines'] = import_runs(db, args.runs, start, end)
        return {**build_report(db, start, end), 'import': stats}


def main():
    parser = argparse.ArgumentParser(description='导入监控事件，或从脱敏消息和 D06 分析库生成分享、使用回访及渠道周报。')
    parser.add_argument('input', type=Path, help='监控 JSONL 导出或配合 --monitor-sqlite 使用的监控 SQLite')
    parser.add_argument('database', type=Path, help='导入时为独立输出库，报表时为只读 D06 分析库')
    parser.add_argument('start_date', help='起始日期 YYYY-MM-DD，含当日')
    parser.add_argument('end_date', help='结束日期 YYYY-MM-DD，含当日')
    parser.add_argument('--runs', type=Path, help='可选的 runs.jsonl，用于识别已采集的无事件日期')
    parser.add_argument('--monitor-sqlite', action='store_true',
                        help='只读监控 SQLite 消息表，使用服务端 GROWTH_IDENTITY_KEY 生成身份摘要')
    reports = parser.add_mutually_exclusive_group()
    reports.add_argument('--share-report', action='store_true',
                         help='只读分享报表，起始日为接收 cohort 下界，结束日为最后已结算日')
    reports.add_argument('--usage-report', action='store_true',
                         help='只读使用与回访报表，起始日为输出下界，结束日为最后已结算日')
    reports.add_argument('--weekly-report', action='store_true',
                         help='只读计划复用和渠道投入周报，起始日起统计 7 日 cohort，结束日为最后已结算日')
    parser.add_argument('--costs', type=Path, help='周报可选的渠道投入 JSONL')
    parser.add_argument('--history-start', help='使用与回访报表的完整可观测历史起始日 YYYY-MM-DD')
    parser.add_argument('--environment', choices=ENVIRONMENTS[:3], help='报表使用的单一运行环境')
    parser.add_argument('--verified-identity', action='store_true',
                        help='已完成 D06 身份语义和稳定性核验，可输出去重人数')
    args = parser.parse_args()
    try:
        start, end = parse_date(args.start_date), parse_date(args.end_date)
        if start > end:
            raise ValueError('起始日期须早于或等于结束日期')
        if args.history_start is not None and not (args.usage_report or args.weekly_report):
            raise ValueError('--history-start 仅供使用与回访报表及周报使用')
        if args.costs is not None and not args.weekly_report:
            raise ValueError('--costs 仅供周报使用')
        if (args.share_report or args.usage_report or args.weekly_report) and end == date.max:
            raise ValueError('结束日须早于 9999-12-31')
        if args.share_report:
            report = run_share_report(args, start, end)
        elif args.usage_report:
            report = run_usage_report(args, start, end)
        elif args.weekly_report:
            report = run_weekly_report(args, start, end)
        else:
            if args.environment or args.verified_identity:
                raise ValueError('--environment 和 --verified-identity 仅供只读报表使用')
            report = run(args, start, end)
        print(json.dumps(report, ensure_ascii=False, indent=2))
    except ValueError as error:
        parser.error(str(error))
    except (OSError, sqlite3.Error):
        parser.exit(1, '读取输入或写入 SQLite 失败，请检查文件和输出路径。\n')


if __name__ == '__main__':
    main()
