const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { randomBytes, createHash, createHmac } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const CLI = path.join(__dirname, '../scripts/growth-event-import.py');
const START = '2026-10-29';
const END = '2026-11-04';

function makeWorkspace(t, env = process.env) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-event-import-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const database = path.join(directory, 'events.sqlite');
    return {
        database,
        write(name, content) {
            const file = path.join(directory, name);
            fs.writeFileSync(file, content);
            return file;
        },
        run(input, ...options) {
            return runPython(directory, [CLI, input, database, START, END, ...options], env);
        }
    };
}

function runPython(directory, args, env, input = '') {
    const stdin = path.join(directory, 'stdin.txt');
    const stdout = path.join(directory, 'stdout.json');
    const stderr = path.join(directory, 'stderr.txt');
    fs.writeFileSync(stdin, input);
    const fds = [fs.openSync(stdin, 'r'), fs.openSync(stdout, 'w'), fs.openSync(stderr, 'w')];
    try {
        const result = spawnSync('python3', args, { env, stdio: fds, timeout: 10000 });
        assert.ifError(result.error);
        return {
            status: result.status,
            stdout: fs.readFileSync(stdout, 'utf8'),
            stderr: fs.readFileSync(stderr, 'utf8')
        };
    } finally {
        for (const fd of fds) fs.closeSync(fd);
    }
}

function logFromApp(t) {
    const messages = [];
    globalThis.wx = {
        getRealtimeLogManager: () => ({ info: (message) => messages.push(message) }),
        getAccountInfoSync: () => ({ miniProgram: { envVersion: 'trial' } })
    };
    t.after(() => { delete globalThis.wx; });
    t.mock.method(console, 'info', () => {});
    const { trackEvent } = require('../utils/events');
    const { createRuntimeId } = require('../utils/entry');
    trackEvent('page_view', 'index', {
        sessionId: createRuntimeId('s'), entry: { entryId: createRuntimeId('e') }
    }, {}, createRuntimeId('p'));
    assert.equal(messages.length, 1);
    return messages[0];
}

test('D05 imports monitor exports and real serializer output idempotently, with coverage and bad-line counts', (t) => {
    const { write, run, database } = makeWorkspace(t);
    const legacy = {
        event: 'calculate_success', page: 'index', appVersion: '1.2.0', sessionId: 'mock-session',
        payload: { source: 'preset', presetName: '日落' }
    };
    const legacyMetadata = {
        report_date: START, timestamp: 100, traceid: 'mock-trace', url: 'pages/index/index', level: 2
    };
    const legacyExport = write('realtime_events.jsonl', JSON.stringify({ ...legacyMetadata, ...legacy }) + '\n');
    const next = logFromApp(t);
    const nextFields = JSON.parse(next.slice('[EVENT] '.length));
    const input = write('realtime_log_messages.jsonl', [
        JSON.stringify({ ...legacyMetadata, marker: 'EVENT', message: `[EVENT] ${JSON.stringify(legacy)}` }),
        JSON.stringify({ report_date: START, message: next }),
        JSON.stringify({ report_date: START, timestamp: 102, message: next }),
        JSON.stringify({ report_date: '2026-10-30', message: next }),
        JSON.stringify({ report_date: '2026-11-01', message: `[EVENT] ${JSON.stringify({
            ...nextFields, eventId: 'evt_mock_trial_2'
        })}` }),
        JSON.stringify({ report_date: START, message: '[DEBUG] mock-log' }),
        JSON.stringify({ report_date: START, message: '[EVENT] {mock-broken' }),
        JSON.stringify({ report_date: START, ...nextFields, eventId: null }),
        JSON.stringify({ report_date: '2026-02-30', ...legacy }),
        JSON.stringify({ report_date: '2026-10-28', ...legacy }),
        JSON.stringify({ report_date: START, event: 'page_view', eventVersion: 2 }),
        '{mock-broken',
        ''
    ].join('\n'));
    const runs = write('runs.jsonl', [
        JSON.stringify({ report_date: START, status: 'complete', realtime_log_total: 3 }),
        JSON.stringify({ report_date: '2026-10-30', status: 'partial', realtime_log_total: null }),
        JSON.stringify({ report_date: '2026-10-31', status: 'complete', realtime_log_total: 0 }),
        JSON.stringify({ report_date: '2026-11-02', status: 'complete', realtime_log_total: 2 }),
        JSON.stringify({ report_date: '2026-11-04', realtime_log_total: false }),
        ''
    ].join('\n'));

    const projected = run(legacyExport);
    assert.equal(projected.status, 0, projected.stderr);
    assert.deepEqual(JSON.parse(projected.stdout).eventVersions, { legacy: 1, 1: 0 });

    const first = run(input, '--runs', runs);
    const second = run(input, '--runs', runs);
    assert.equal(first.status, 0, first.stderr);
    assert.equal(second.status, 0, second.stderr);
    const { import: firstImport, identityCoverage, ...coverage } = JSON.parse(first.stdout);
    const { import: secondImport, identityCoverage: repeatedIdentity, ...repeatedCoverage } = JSON.parse(second.stdout);
    assert.deepEqual(coverage, {
        startDate: START, endDate: END, timezone: 'Asia/Shanghai',
        missingDates: ['2026-10-30', '2026-11-03', '2026-11-04'],
        zeroLogDates: ['2026-10-31'], eventOnlyDates: ['2026-11-01'],
        eventCount: 3, eventVersions: { legacy: 1, 1: 2 }
    });
    assert.deepEqual(repeatedCoverage, coverage);
    assert.deepEqual(repeatedIdentity, identityCoverage);
    assert.equal(identityCoverage.status, 'unavailable');
    assert.equal(identityCoverage.withoutDigest, 3);
    assert.deepEqual(firstImport, {
        inserted: 2, duplicates: 3, badLines: 4, otherLogs: 1, outsideWindow: 1,
        unsupportedVersions: { 2: 1 }, badRunLines: 1
    });
    assert.deepEqual(secondImport, { ...firstImport, inserted: 0, duplicates: 5 });
    assert.doesNotMatch(first.stdout, /mock-|mock_|evt_/);
    assert.doesNotMatch(fs.readFileSync(database).toString('utf8'), /mock-|mock_|evt_|日落/);
});

function python(source, file, input) {
    const result = runPython(path.dirname(file), ['-c', source, file], process.env, input);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
}

function importSyntheticUsage(source, output, history, end, env) {
    const directory = path.dirname(output);
    const monitor = path.join(directory, 'synthetic-usage.sqlite');
    python(`
import json, sqlite3, sys
with sqlite3.connect(sys.argv[1]) as db:
    db.execute("DROP TABLE IF EXISTS realtime_log_messages")
    db.execute("""CREATE TABLE realtime_log_messages (
        report_date TEXT, message_id INTEGER, timestamp INTEGER, level INTEGER,
        url TEXT, traceid TEXT, marker TEXT, message TEXT, openid TEXT)""")
    db.executemany("""INSERT INTO realtime_log_messages
        (report_date, message_id, message, openid) VALUES (?, ?, ?, ?)""", [
            (row['report_date'], index, row['message'], row.get('openid'))
            for index, row in enumerate(json.load(sys.stdin))
        ])
`, monitor, JSON.stringify(source));
    const result = runPython(directory, [CLI, monitor, output, history, end, '--monitor-sqlite'], {
        ...env, GROWTH_IDENTITY_KEY: randomBytes(32).toString('hex')
    });
    assert.equal(result.status, 0, result.stderr);
}

test('D16 attributes a 7-day mature receiver cohort from the read-only report CLI', (t) => {
    const { write, database } = makeWorkspace(t);
    const directory = path.dirname(database);
    const monitor = path.join(directory, 'synthetic-monitor.sqlite');
    const env = { ...process.env, GROWTH_IDENTITY_KEY: randomBytes(32).toString('hex') };
    const reportEnv = { ...env };
    delete reportEnv.GROWTH_IDENTITY_KEY;
    const start = '2026-10-29';
    const end = '2026-11-06';
    const rows = [];
    function add(day, clock, subject, event, plan, batch, environment = 'trial', action = 'use_plan') {
        const payload = { planId: `plan_demo_card_${plan}` };
        if (event === 'plan_effective_use') payload.action = action;
        else payload.shareBatch = `share_demo_card_${batch}`;
        const message = '[EVENT] ' + JSON.stringify({
            event, payload, eventVersion: 1, environment,
            eventId: `evt_demo_report_${(rows.length + 1).toString(36)}`,
            ts: Date.parse(`${day}T${clock}+08:00`)
        });
        rows.push({ report_date: day, subject, message });
    }
    const intent = 'share_intent';
    const open = 'shared_plan_open';
    const use = 'plan_effective_use';
    const previous = '2026-10-28';
    const deadline = '2026-11-05';
    add(previous, '23:00:00', 'sender', intent, 'sender', 'a');
    add(previous, '23:00:00', 'sender', intent, 'sender', 'b');
    add(previous, '23:15:00', 'earlier', open, 'earlier1', 'a');
    add(start, '00:10:00', 'first', open, 'first1', 'a');
    add(start, '00:11:00', 'first', open, 'first1', 'b');
    add(start, '00:12:00', 'first', use, 'first1', undefined, 'trial', 'save_plan');
    add(start, '00:12:00', 'sender', open, 'self', 'a');
    add(start, '00:13:00', 'sender', use, 'self');
    add(start, '00:14:00', 'first', use, 'different');
    add(start, '00:14:00', 'other', use, 'first1');
    add(start, '00:15:00', 'earlier', open, 'earlier2', 'a');
    add(start, '00:16:00', 'earlier', use, 'earlier2');
    add(start, '00:17:00', 'late', open, 'late1', 'a');
    add(start, '00:18:00', 'boundary', open, 'boundary1', 'b');
    add(deadline, '00:09:00', 'first', open, 'first2', 'b');
    add(deadline, '00:11:00', 'first', use, 'first1');
    add(deadline, '00:11:00', 'first', use, 'first2');
    add(deadline, '00:12:00', 'first', use, 'first2');
    add(deadline, '00:16:00', 'late', open, 'late2', 'a');
    add(deadline, '00:17:01', 'late', use, 'late2');
    add(deadline, '00:18:00', 'boundary', use, 'boundary1', undefined, 'trial', 'reuse_plan');
    add(end, '23:59:59', 'pending', open, 'pending1', 'a');
    add(end, '23:59:59', 'pending', use, 'pending1');
    add(start, '00:20:00', 'other-environment', open, 'ignore', 'unknown', 'release');
    add(start, '00:21:00', null, open, 'unknownid', 'a');
    const unidentified = rows.pop();
    const replays = [rows[3], { ...rows[3], report_date: '2026-10-30' }];
    const jsonl = (items) => items.map((item) => JSON.stringify(item)).join('\n');
    python(`
import json, sqlite3, sys
with sqlite3.connect(sys.argv[1]) as db:
    db.execute("""CREATE TABLE realtime_log_messages (
        report_date TEXT, message_id INTEGER, timestamp INTEGER, level INTEGER,
        url TEXT, traceid TEXT, marker TEXT, message TEXT, openid TEXT)""")
    db.executemany("""INSERT INTO realtime_log_messages
        (report_date, message_id, openid, message) VALUES (?, ?, ?, ?)""", [
            (row["report_date"], index, row["subject"], row["message"])
            for index, row in enumerate(json.load(sys.stdin))
        ])
`, monitor, JSON.stringify([...rows, ...replays, unidentified]));
    const imported = runPython(directory, [CLI, monitor, database, previous, end, '--monitor-sqlite'], env);
    assert.equal(imported.status, 0, imported.stderr);
    const sourceBefore = fs.readFileSync(database);
    const days = ['2026-10-29', '2026-10-30', '2026-10-31', ...Array.from({ length: 6 }, (_, i) => `2026-11-0${i + 1}`)];
    const runs = days.map(report_date => ({
        report_date, status: 'complete',
        realtime_log_total: Number(rows.some(row => row.report_date === report_date))
    }));
    const runsInput = write('runs.jsonl', jsonl(runs));
    const exportOf = (source) => jsonl(source.map(({ report_date, message }) => ({ report_date, message })));
    const messages = write('messages.jsonl', exportOf([...rows, ...replays, unidentified]));
    const report = (input = messages, withRuns = runsInput, verified = true, db = database) => {
        const args = [CLI, input, db, start, end, '--share-report', '--environment', 'trial', '--runs', withRuns];
        if (verified) args.push('--verified-identity');
        const result = runPython(directory, args, reportEnv);
        assert.equal(result.status, 0, result.stderr);
        assert.doesNotMatch(result.stdout, /evt_demo|share_demo|plan_demo|other-environment|sender/);
        return JSON.parse(result.stdout);
    };
    const unverified = report(messages, runsInput, false);
    assert.equal(unverified.status, 'identity_unavailable');
    assert.equal(unverified.observed, null);
    assert.equal(unverified.conversionRate, null);
    const partial = report();
    assert.equal(partial.status, 'incomplete');
    assert.equal(partial.identityCoverage.withoutDigest, 1);
    assert.equal(partial.conversionRate, null);

    // Rebuild the fixture without the unidentified log, as if the source were complete.
    python(`import sqlite3, sys
with sqlite3.connect(sys.argv[1]) as db:
    db.execute("DELETE FROM realtime_log_messages WHERE openid IS NULL")
`, monitor);
    const completeDatabase = path.join(directory, 'complete.sqlite');
    const rebuilt = runPython(directory, [CLI, monitor, completeDatabase, previous, end, '--monitor-sqlite'], env);
    assert.equal(rebuilt.status, 0, rebuilt.stderr);
    assert.deepEqual(fs.readFileSync(database), sourceBefore);
    const completeBefore = fs.readFileSync(completeDatabase);
    const completeMessages = write('complete-messages.jsonl', exportOf([...rows, ...replays]));
    const completeReport = (input = completeMessages, withRuns = runsInput) => report(input, withRuns, true, completeDatabase);
    const complete = completeReport();
    assert.equal(complete.status, 'ready');
    assert.deepEqual(complete.observed, {
        recipientBatchPairs: 5, openedBatches: 2, pendingPairs: 1, maturePairs: 4, matureConvertedPairs: 2
    });
    assert.deepEqual(complete.diagnostics, { selfOpens: 1, unmatchedOpens: 0, unresolvedOpens: 0, repeatOpens: 3 });
    assert.equal(complete.conversionRate, 0.5);
    assert.equal(complete.events.duplicates, 2);
    assert.deepEqual(completeReport(), complete);
    assert.deepEqual(fs.readFileSync(completeDatabase), completeBefore);

    const partialRuns = write('partial-runs.jsonl', jsonl(runs.filter(row => row.report_date !== '2026-11-02')));
    const gap = completeReport(completeMessages, partialRuns);
    assert.equal(gap.status, 'incomplete');
    assert.deepEqual(gap.missingCollectionDates, ['2026-11-02']);
    assert.equal(gap.conversionRate, null);
    const truncated = completeReport(write('truncated-messages.jsonl', exportOf(rows.slice(1))));
    assert.equal(truncated.status, 'incomplete');
    assert.equal(truncated.events.missingImportedEvents, 1);
    assert.equal(truncated.conversionRate, null);
});

test('D23 counts effective users and mature natural-day return windows from synthetic data', (t) => {
    const { write, database } = makeWorkspace(t);
    const directory = path.dirname(database);
    const env = { ...process.env };
    delete env.GROWTH_IDENTITY_KEY;
    const history = '2026-10-30';
    const start = '2026-11-01';
    const end = '2026-11-29';
    const future = '2026-11-30';
    const rows = [];
    const subject = code => `synthetic-d23-${code}`;
    const add = (day, clock, user, event, payload = {}, environment = 'trial') => {
        const report_date = typeof day === 'string' ? day : `2026-11-${String(day).padStart(2, '0')}`;
        const message = '[EVENT] ' + JSON.stringify({
            event, eventVersion: 1, eventId: `evt_d23_synthetic_${rows.length.toString(36)}`, environment,
            appVersion: '1.2.0', ts: Date.parse(`${report_date}T${clock}:00+08:00`), payload
        });
        const row = { report_date, message, openid: user && subject(user) };
        rows.push(row);
        return row;
    };
    const use = (day, clock, user, action = 'use_plan', environment = 'trial') =>
        add(day, clock, user, 'plan_effective_use', { action, planId: 'plan_d23_synthetic_1' }, environment);
    const page = (day, clock, user) => add(day, clock, user, 'page_view');
    const entry = (day, user, channel, campaign, sceneKey) =>
        add(day, '00:01', user, 'entry_open', { currentSource: { channel, campaign }, sceneKey });

    entry(history, 'D', 'tutorial', 'sunset', 'sunset');
    use('2026-10-31', '23:59', 'old');
    use(1, '00:00', 'old', 'reuse_plan');
    entry(1, 'A', 'tutorial', 'sunset', 'sunset');
    entry(1, 'F', 'tutorial', 'sunset', 'sunset');
    entry(1, 'B', 'photo_club', 'sunset_walk', 'sunset');
    entry(1, 'C', 'unapproved-name', 'unapproved-campaign', 'unapproved-scene');
    const replay = use(1, '00:02', 'A', 'calculate');
    use(1, '00:03', 'B', 'copy_result');
    use(1, '23:59', 'C', 'save_plan');
    page(1, '23:59', 'C');
    use(1, '23:59', 'C', 'reuse_plan');
    add(1, '00:02', 'F', 'calculate_success', { source: 'preset' });
    use(1, '00:02', 'release-only', 'use_plan', 'release');
    use(2, '00:01', 'D');
    page(8, '23:59', 'A');
    page(9, '00:00', 'B');
    use(9, '23:59', 'D');
    use(23, '00:01', 'E');
    use(24, '00:01', 'E');
    use(end, '00:00', 'A');
    use(end, '23:59', 'A');
    use(future, '00:00', 'B');
    rows.push(replay, { ...replay, report_date: '2026-11-03' });
    rows.push({ report_date: '2026-11-12', message: '[DEBUG] synthetic collection' });

    const jsonl = items => items.map(item => JSON.stringify(item)).join('\n');
    const messages = items => write('usage-messages.jsonl', jsonl(items.map(({ report_date, message }) => ({
        report_date, message
    }))));
    const runs = Array.from({ length: 31 }, (_, offset) => {
        const report_date = new Date(Date.parse(history) + offset * 86400000).toISOString().slice(0, 10);
        return { report_date, status: 'complete', realtime_log_total: Number(rows.some(row => row.report_date === report_date)) };
    });
    const runsFile = items => write('usage-runs.jsonl', jsonl(items));

    importSyntheticUsage(rows, database, history, future, env);
    const dbBefore = fs.readFileSync(database);
    function report({ source = rows, collection = runs, db = database, verified = true,
        from = start, through = end, historyStart = history } = {}) {
        const args = [CLI, messages(source), db, from, through, '--usage-report', '--environment', 'trial',
            '--history-start', historyStart, '--runs', runsFile(collection)];
        if (verified) args.push('--verified-identity');
        const result = runPython(directory, args, env);
        assert.equal(result.status, 0, result.stderr);
        assert.doesNotMatch(result.stdout, /synthetic-d23|evt_d23|plan_d23|unapproved-/);
        return JSON.parse(result.stdout);
    }

    const result = report();
    assert.equal(result.status, 'ready');
    assert.equal(result.timezone, 'Asia/Shanghai');
    assert.equal(result.events.duplicates, 2);
    assert.equal(result.identityCoverage.ratio, 1);
    assert.equal(result.daily[history], undefined);
    assert.equal(result.daily[future], undefined);
    assert.deepEqual(result.daily[start], {
        effectiveDau: 4, firstEffectiveUsers: 3, returningEffectiveUsers: 1,
        firstVisit: { visitors: 4, firstEffectiveUsers: 3, rate: 0.75 },
        firstVisitBreakdown: [
            { channel: 'photo_club', campaign: 'sunset_walk', appVersion: '1.2.0', sceneKey: 'sunset',
                visitors: 1, firstEffectiveUsers: 1, rate: 1 },
            { channel: 'tutorial', campaign: 'sunset', appVersion: '1.2.0', sceneKey: 'sunset',
                visitors: 2, firstEffectiveUsers: 1, rate: 0.5 },
            { channel: 'unknown', campaign: 'unknown', appVersion: '1.2.0', sceneKey: 'unknown',
                visitors: 1, firstEffectiveUsers: 1, rate: 1 }
        ]
    });
    assert.equal(result.daily['2026-11-02'].firstEffectiveUsers, 1);
    assert.equal(result.daily['2026-11-02'].firstVisit.visitors, 0);
    assert.equal(result.daily['2026-11-08'].effectiveDau, 0);
    assert.equal(result.daily[end].returningEffectiveUsers, 1);
    const { '7': seven, '28': twentyEight } = result.retention;
    assert.deepEqual(seven, {
        status: 'ready', matureUsers: 4, pendingUsers: 1, returnedUsers: 2, effectiveReturnUsers: 1,
        returnRate: 0.5, effectiveReturnRate: 0.25,
        byFirstEffectiveDate: {
            [start]: { status: 'ready', users: 3, returnedUsers: 1, effectiveReturnUsers: 0 },
            '2026-11-02': { status: 'ready', users: 1, returnedUsers: 1, effectiveReturnUsers: 1 },
            '2026-11-23': { status: 'awaiting_maturity', users: 1, returnedUsers: null, effectiveReturnUsers: null }
        }
    });
    assert.equal(twentyEight.matureUsers, 3);
    assert.equal(twentyEight.pendingUsers, 2);
    assert.equal(twentyEight.returnedUsers, 2);
    assert.equal(twentyEight.effectiveReturnUsers, 1);
    assert.equal(twentyEight.returnRate, 2 / 3);
    assert.equal(twentyEight.effectiveReturnRate, 1 / 3);
    assert.deepEqual(report({ source: [...rows].reverse() }), result);
    const immature = report({ through: '2026-11-28' }).retention['28'];
    assert.equal(immature.status, 'awaiting_maturity');
    assert.equal(immature.pendingUsers, 5);
    assert.equal(immature.returnRate, null);

    function assertSuppressed(incomplete, status = 'incomplete') {
        assert.equal(incomplete.status, status);
        assert.equal(incomplete.daily, null);
        assert.equal(incomplete.retention, null);
    }
    assertSuppressed(report({ verified: false }), 'identity_unavailable');
    const gap = report({ collection: runs.filter(row => row.report_date !== history) });
    assertSuppressed(gap);
    assert.deepEqual(gap.missingCollectionDates, [history]);
    const truncated = report({ source: rows.filter(row => row !== rows[1]) });
    assertSuppressed(truncated);
    assert.equal(truncated.events.missingImportedEvents, 1);
    const noMessages = report({ source: rows.filter(row => row.report_date !== '2026-11-12') });
    assertSuppressed(noMessages);
    assert.deepEqual(noMessages.missingCollectionDates, ['2026-11-12']);
    const conflictingRun = report({ collection: [...runs, { report_date: start, status: 'complete', realtime_log_total: 0 }] });
    assertSuppressed(conflictingRun);
    assert.deepEqual(conflictingRun.missingCollectionDates, [start]);
    const conflictingEvent = report({ source: [...rows, { ...replay, message: replay.message.replace('calculate', 'save_plan') }] });
    assertSuppressed(conflictingEvent);
    assert.equal(conflictingEvent.events.conflictingEventIds, 1);

    const unidentified = add(4, '12:00', null, 'page_view');
    const withUnknown = path.join(directory, 'partial-usage.sqlite');
    runs.find(row => row.report_date === unidentified.report_date).realtime_log_total = 1;
    const unmatched = report();
    assertSuppressed(unmatched);
    assert.equal(unmatched.events.unmatchedExportEvents, 1);
    importSyntheticUsage(rows, withUnknown, history, future, env);
    const partial = report({ db: withUnknown });
    assertSuppressed(partial);
    assert.equal(partial.identityCoverage.withoutDigest, 1);
    assert.equal(partial.events.unmatchedExportEvents, 0);

    const zero = '2026-11-15';
    const empty = report({ from: zero, through: zero, historyStart: zero, source: [] });
    assert.equal(empty.status, 'ready');
    assert.equal(empty.identityCoverage.ratio, null);
    assert.equal(empty.daily[zero].effectiveDau, 0);
    assert.equal(empty.retention['7'].status, 'no_cohort');
    assert.equal(empty.retention['7'].returnRate, null);
    assert.deepEqual(fs.readFileSync(database), dbBefore);
});

test('D24 weekly CLI reconciles first-save and channel cohorts with costs from synthetic input', (t) => {
    const { write, database } = makeWorkspace(t);
    const directory = path.dirname(database);
    const env = { ...process.env };
    delete env.GROWTH_IDENTITY_KEY;
    const history = '2026-10-31';
    const start = '2026-11-01';
    const weekEnd = '2026-11-07';
    const end = '2026-12-05';
    const tutorial = { channel: 'tutorial', campaign: 'sunset' };
    const club = { channel: 'photo_club', campaign: 'sunset_walk' };
    const rows = [];
    function add(day, user, event, payload = {}, clock = '12:00', environment = 'trial') {
        const message = '[EVENT] ' + JSON.stringify({
            event, payload, environment, eventVersion: 1, appVersion: '1.2.0',
            eventId: `evt_d24_sample_${rows.length.toString(36)}`,
            ts: Date.parse(`${day}T${clock}:00+08:00`)
        });
        const row = { report_date: day, openid: `d24-private-${user}`, message };
        rows.push(row);
        return row;
    }
    const entry = (day, user, currentSource, clock = '00:00') => add(day, user, 'entry_open', {
        currentSource, firstSource: club
    }, clock);
    const use = (day, user, action, clock, planId = 'plan_d24_sample_1') =>
        add(day, user, 'plan_effective_use', { action, planId }, clock);
    const save = (day, user, clock) => use(day, user, 'save_plan', clock);
    const reuse = (day, user, clock, planId) => use(day, user, 'reuse_plan', clock, planId);

    save(history, 'old-saver');
    add(history, 'returning-saver', 'page_view');
    add(history, 'reuse-without-observed-save', 'page_view');
    entry(start, 'a', tutorial);
    entry(start, 'b', tutorial);
    add(start, 'b', 'calculate_success', { source: 'preset' });
    save(start, 'a', '22:00');
    reuse(start, 'a', '23:59');
    entry('2026-11-02', 'a', club);
    const duplicate = reuse('2026-11-02', 'a', '00:01', 'plan_d24_sample_2');
    save('2026-11-02', 'a');
    use('2026-11-02', 'b', 'calculate');
    entry('2026-11-02', 'c', club);
    save('2026-11-02', 'c');
    reuse('2026-11-02', 'c', '23:59');
    save('2026-11-02', 'old-saver');
    add('2026-11-03', 'e', 'page_view');
    entry('2026-11-03', 'e', tutorial, '12:01');
    reuse('2026-11-03', 'reuse-without-observed-save');
    reuse('2026-11-03', 'old-saver');
    save('2026-11-05', 'returning-saver');
    entry(weekEnd, 'd', { channel: 'tutorial' });
    save(weekEnd, 'd');
    save('2026-11-08', 'outside-week');
    add('2026-11-08', 'other-environment', 'page_view', {}, '00:00', 'release');
    add('2026-11-09', 'c', 'page_view');
    reuse('2026-11-29', 'a');
    reuse('2026-12-01', 'c');
    use('2026-12-02', 'returning-saver', 'use_plan');
    reuse('2026-12-04', 'returning-saver');
    reuse(end, 'd', '23:59');
    rows.push(duplicate, { ...duplicate, report_date: '2026-11-03' });
    importSyntheticUsage(rows, database, history, end, env);
    const initialDb = fs.readFileSync(database);
    const runs = Array.from({ length: 36 }, (_, offset) => {
        const report_date = new Date(Date.parse(history) + offset * 86400000).toISOString().slice(0, 10);
        return { report_date, status: 'complete', realtime_log_total: Number(rows.some(row => row.report_date === report_date)) };
    });
    const tutorialCost = { week_start: start, ...tutorial, material_minutes: 60, activity_minutes: 30, direct_cost_fen: 900 };
    const clubCost = { week_start: start, ...club, material_minutes: 15, activity_minutes: 0, direct_cost_fen: null };
    const costs = [tutorialCost, { ...tutorialCost }, clubCost, { ...clubCost, week_start: '2026-11-08', direct_cost_fen: 5 }];
    const jsonl = items => items.map(item => JSON.stringify(item)).join('\n');
    function runReport({ source = rows, collection = runs, costRows = costs, db = database, verified = true,
        through = end, from = start, historyStart = history } = {}) {
        const inputs = {
            messages: jsonl(source.map(({ report_date, message }) => ({ report_date, message }))),
            runs: jsonl(collection)
        };
        const args = [CLI, write('weekly-messages.jsonl', inputs.messages), db, from, through, '--weekly-report',
            '--environment', 'trial', '--history-start', historyStart, '--runs', write('weekly-runs.jsonl', inputs.runs)];
        if (costRows !== null) {
            inputs.costs = jsonl(costRows);
            args.push('--costs', write('weekly-costs.jsonl', inputs.costs));
        }
        if (verified) args.push('--verified-identity');
        const result = runPython(directory, args, env);
        if (result.status !== 0) return result;
        assert.doesNotMatch(result.stdout, /d24-private|evt_d24|plan_d24|weekly-.+jsonl|subject_digest/);
        const report = JSON.parse(result.stdout);
        assert.deepEqual(report.sampleSha256, Object.fromEntries(Object.entries(inputs).map(([key, input]) =>
            [key, createHash('sha256').update(input).digest('hex')])));
        return report;
    }

    const result = runReport();
    assert.equal(result.status, 'ready');
    assert.equal(result.weekEndDate, weekEnd);
    assert.equal(result.settledThrough, end);
    assert.equal(result.events.duplicates, 2);
    assert.equal(result.identityCoverage.ratio, 1);
    assert.deepEqual(result.planReuse, {
        status: 'ready', matureUsers: 4, pendingUsers: 0, reusedUsers: 2, rate: 0.5,
        byFirstSaveDate: {
            [start]: { status: 'ready', matureUsers: 1, pendingUsers: 0, reusedUsers: 1, rate: 1 },
            '2026-11-02': { status: 'ready', matureUsers: 1, pendingUsers: 0, reusedUsers: 0, rate: 0 },
            '2026-11-05': { status: 'ready', matureUsers: 1, pendingUsers: 0, reusedUsers: 0, rate: 0 },
            [weekEnd]: { status: 'ready', matureUsers: 1, pendingUsers: 0, reusedUsers: 1, rate: 1 }
        }
    });
    assert.deepEqual(result.attribution, {
        firstObserved: { unknownUsers: 2, totalUsers: 5, unknownRatio: 0.4, knownRatio: 0.6 },
        firstEffective: { unknownUsers: 1, totalUsers: 3, unknownRatio: 1 / 3, knownRatio: 2 / 3 }
    });
    assert.deepEqual(result.costCoverage, { status: 'incomplete', currency: 'CNY', badLines: 0, duplicates: 1, conflictingGroups: 0 });
    const [clubGroup, tutorialGroup, unknown] = result.channels;
    assert.deepEqual(tutorialGroup, {
        ...tutorial,
        acquisition: { visitors: 2, firstEffectiveUsers: 1, rate: 0.5, retention: {
            '7': { status: 'ready', matureUsers: 1, pendingUsers: 0, returnedUsers: 1, rate: 1 },
            '28': { status: 'ready', matureUsers: 1, pendingUsers: 0, returnedUsers: 1, rate: 1 }
        } },
        costs: { status: 'complete', materialMinutes: 60, activityMinutes: 30, directCostFen: 900, missingFields: [],
            directCostFenPerFirstObservedUser: 450, directCostFenPerFirstEffectiveUser: 900 }
    });
    assert.equal(clubGroup.acquisition.retention['7'].returnedUsers, 1);
    assert.equal(clubGroup.acquisition.retention['28'].matureUsers, 1);
    assert.equal(clubGroup.costs.status, 'partial');
    assert.equal(clubGroup.costs.activityMinutes, 0);
    assert.equal(clubGroup.costs.directCostFen, null);
    assert.deepEqual(clubGroup.costs.missingFields, ['directCostFen']);
    assert.equal(clubGroup.costs.directCostFenPerFirstEffectiveUser, null);
    assert.equal(unknown.channel, 'unknown');
    assert.equal(unknown.acquisition.visitors, 2);
    assert.equal(unknown.costs.status, 'unattributed');

    const zero = runReport({ costRows: [{ ...clubCost, direct_cost_fen: 0 }] });
    assert.equal(zero.channels[0].costs.directCostFenPerFirstEffectiveUser, 0);
    assert.equal(zero.channels[1].costs.status, 'missing');
    assert.equal(runReport({ costRows: null }).costCoverage.status, 'not_provided');
    const complete = runReport({ costRows: [tutorialCost, { ...clubCost, direct_cost_fen: 0 }] });
    assert.equal(complete.costCoverage.status, 'complete');
    const conflict = runReport({ costRows: [...costs, { ...tutorialCost, direct_cost_fen: 50 }, { ...tutorialCost, direct_cost_fen: 50 }] });
    assert.equal(conflict.costCoverage.conflictingGroups, 1);
    assert.equal(conflict.costCoverage.duplicates, 2);
    assert.equal(conflict.channels[1].costs.status, 'conflict');
    assert.equal(conflict.channels[1].costs.directCostFen, null);
    const malformed = runReport({ costRows: [...costs, { ...clubCost, direct_cost_fen: -1 }] });
    assert.equal(malformed.costCoverage.badLines, 1);
    assert.equal(malformed.channels[1].costs.directCostFenPerFirstObservedUser, null);
    const empty = runReport({ from: '2026-11-10', through: '2026-11-16', historyStart: '2026-11-10', source: [],
        costRows: [{ ...tutorialCost, week_start: '2026-11-10' }] });
    assert.equal(empty.planReuse.status, 'no_cohort');
    assert.equal(empty.attribution.firstObserved.unknownRatio, null);
    assert.equal(empty.channels[0].acquisition.visitors, 0);
    assert.equal(empty.channels[0].costs.directCostFenPerFirstObservedUser, null);

    const pending = runReport({ through: weekEnd });
    assert.equal(pending.planReuse.status, 'awaiting_maturity');
    assert.equal(pending.planReuse.pendingUsers, 4);
    assert.equal(pending.planReuse.rate, null);
    assert.equal(pending.channels[1].acquisition.retention['7'].rate, null);
    const partlyMature = runReport({ through: '2026-11-29' });
    assert.equal(partlyMature.planReuse.matureUsers, 1);
    assert.equal(partlyMature.planReuse.pendingUsers, 3);
    assert.equal(partlyMature.planReuse.reusedUsers, 1);
    const invalidWindow = runReport({ through: '2026-11-06' });
    assert.equal(invalidWindow.status, 2);
    assert.match(invalidWindow.stderr, /7 个自然日/);

    const unverified = runReport({ verified: false });
    assert.equal(unverified.status, 'identity_unavailable');
    const gap = runReport({ collection: runs.filter(row => row.report_date !== history) });
    assert.deepEqual(gap.missingCollectionDates, [history]);
    const truncated = runReport({ source: rows.slice(1) });
    assert.equal(truncated.events.missingImportedEvents, 1);
    const noIdentity = path.join(directory, 'unknown-subject-weekly.sqlite');
    importSyntheticUsage(rows.map((row, index) => index === 0 ? { ...row, openid: null } : row), noIdentity, history, end, env);
    const partial = runReport({ db: noIdentity });
    assert.equal(partial.identityCoverage.withoutDigest, 1);
    for (const incomplete of [unverified, gap, truncated, partial]) {
        assert.notEqual(incomplete.status, 'ready');
        assert.equal(incomplete.planReuse, null);
        assert.equal(incomplete.attribution, null);
        assert.equal(incomplete.channels[1].acquisition, null);
        assert.equal(incomplete.channels[1].costs.directCostFen, 900);
        assert.equal(incomplete.channels[1].costs.directCostFenPerFirstEffectiveUser, null);
    }
    assert.deepEqual(runReport(), result);
    assert.deepEqual(fs.readFileSync(database), initialDb);
});

test('D25 daily and weekly reports retain all tutorial campaigns with duplicate and missing inputs', (t) => {
    const { write, database } = makeWorkspace(t);
    const directory = path.dirname(database);
    const env = { ...process.env };
    delete env.GROWTH_IDENTITY_KEY;
    const week = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'];
    const start = week[0];
    const campaigns = ['clouds', 'stars', 'sunset'];
    const rows = [];
    const add = (campaign, event, payload, hour) => rows.push({
        report_date: start,
        openid: `synthetic-d25-${campaign}`,
        message: '[EVENT] ' + JSON.stringify({
            event, payload, eventVersion: 1, eventId: `evt_d25_sample_${rows.length}`,
            environment: 'trial', appVersion: '1.2.0', ts: Date.parse(`${start}T${hour}:00:00+08:00`)
        })
    });
    for (const campaign of campaigns) {
        add(campaign, 'entry_open', { currentSource: { channel: 'tutorial', campaign }, sceneKey: campaign }, '08');
        add(campaign, 'plan_effective_use', { action: 'use_plan', planId: 'plan_d25_sample_1' }, '09');
    }
    rows.push(rows[0]);
    const end = week.at(-1);
    importSyntheticUsage(rows, database, start, end, env);
    const jsonl = items => items.map(item => JSON.stringify(item)).join('\n');
    const messages = write('d25-messages.jsonl', jsonl(rows.map(({ report_date, message }) => ({ report_date, message }))));
    const coverage = week.map(report_date => ({
        report_date, status: 'complete', realtime_log_total: report_date === start ? rows.length : 0
    }));
    const cloudCost = { week_start: start, channel: 'tutorial', campaign: 'clouds',
        material_minutes: 8, activity_minutes: 0, direct_cost_fen: 0 };
    const starCost = { ...cloudCost, campaign: 'stars', direct_cost_fen: null };
    const costs = write('d25-costs.jsonl', jsonl([cloudCost, cloudCost, starCost]));
    function report(mode, collection = coverage) {
        const runs = write('d25-runs.jsonl', jsonl(collection));
        const args = [CLI, messages, database, start, end, mode, '--environment', 'trial',
            '--history-start', start, '--runs', runs, '--verified-identity'];
        if (mode === '--weekly-report') args.push('--costs', costs);
        const result = runPython(directory, args, env);
        assert.equal(result.status, 0, result.stderr);
        return JSON.parse(result.stdout);
    }

    const usage = report('--usage-report');
    assert.equal(usage.status, 'ready');
    assert.equal(usage.events.duplicates, 1);
    assert.deepEqual(usage.daily[start].firstVisitBreakdown, campaigns.map(campaign => ({
        channel: 'tutorial', campaign, appVersion: '1.2.0', sceneKey: campaign,
        visitors: 1, firstEffectiveUsers: 1, rate: 1
    })));
    const weekly = report('--weekly-report');
    assert.equal(weekly.status, 'ready');
    assert.deepEqual(weekly.channels.map(({ channel, campaign, acquisition, costs }) => [
        channel, campaign, acquisition.visitors, acquisition.firstEffectiveUsers,
        costs.status, costs.directCostFenPerFirstEffectiveUser
    ]), [
        ['tutorial', 'clouds', 1, 1, 'complete', 0],
        ['tutorial', 'stars', 1, 1, 'partial', null],
        ['tutorial', 'sunset', 1, 1, 'missing', null]
    ]);
    assert.equal(weekly.attribution.firstObserved.unknownUsers, 0);
    assert.deepEqual(weekly.costCoverage,
        { status: 'incomplete', currency: 'CNY', badLines: 0, duplicates: 1, conflictingGroups: 0 });
    const missing = report('--weekly-report', coverage.slice(0, -1));
    assert.deepEqual(missing.missingCollectionDates, [end]);
    assert.equal(missing.attribution, null);
});

test('D26 repeat sunset walks split first visits and costs without counting a returning participant twice', (t) => {
    const env = { ...process.env };
    delete env.GROWTH_IDENTITY_KEY;
    const { database, write, run } = makeWorkspace(t, env);
    const first = { channel: 'photo_club', campaign: 'sunset_walk_01' };
    const second = { channel: 'photo_club', campaign: 'sunset_walk_02' };
    const rows = [];
    function visit(day, source, user, used) {
        function add(event, payload, hour) {
            rows.push({
                report_date: day, openid: 'synthetic-d26-' + user,
                message: '[EVENT] ' + JSON.stringify({
                    event, payload, eventVersion: 1, eventId: `evt_d26_sample_${rows.length}`,
                    environment: 'trial', appVersion: '1.2.0', ts: Date.parse(`${day}T${hour}:00:00+08:00`)
                })
            });
        }
        add('entry_open', { currentSource: source, sceneKey: 'sunset' }, '08');
        if (used) add('plan_effective_use', { action: 'use_plan', planId: `plan_d26_sample_${rows.length}` }, '09');
    }
    visit(START, first, 'a', true);
    visit(END, second, 'a', true);
    visit(END, second, 'b', true);
    visit(END, second, 'c', false);
    rows.push(rows[0], rows[1]);
    importSyntheticUsage(rows, database, START, END, env);
    const jsonl = items => items.map(item => JSON.stringify(item)).join('\n');
    const messages = write('messages.jsonl', jsonl(rows.map(({ report_date, message }) => ({ report_date, message }))));
    const runs = Array.from({ length: 7 }, (_, offset) => {
        const report_date = new Date(Date.parse(START) + offset * 86400000).toISOString().slice(0, 10);
        return { report_date, status: 'complete', realtime_log_total: rows.filter(row => row.report_date === report_date).length };
    });
    const cost = { week_start: START, ...first, material_minutes: 10, activity_minutes: 90, direct_cost_fen: 500 };
    const costs = write('costs.jsonl', jsonl([cost, cost, { ...cost, ...second, direct_cost_fen: null }]));
    function report(mode, collection = runs) {
        const result = run(messages, mode, '--environment', 'trial', '--history-start', START,
            '--verified-identity', '--runs', write('runs.jsonl', jsonl(collection)),
            ...(mode === '--weekly-report' ? ['--costs', costs] : []));
        assert.equal(result.status, 0, result.stderr);
        return JSON.parse(result.stdout);
    }
    const usage = report('--usage-report');
    assert.equal(usage.status, 'ready');
    assert.equal(usage.events.duplicates, 2);
    assert.equal(usage.daily[END].returningEffectiveUsers, 1);
    for (const [day, source, visitors] of [[START, first, 1], [END, second, 2]]) {
        assert.deepEqual(usage.daily[day].firstVisitBreakdown, [{
            ...source, sceneKey: 'sunset', appVersion: '1.2.0', visitors, firstEffectiveUsers: 1, rate: 1 / visitors
        }]);
    }
    const weekly = report('--weekly-report');
    assert.equal(weekly.status, 'ready');
    assert.equal(weekly.costCoverage.duplicates, 1);
    assert.deepEqual(weekly.channels.map(({ channel, campaign, acquisition, costs }) => [
        channel, campaign, acquisition.visitors, acquisition.firstEffectiveUsers,
        costs.status, costs.directCostFenPerFirstEffectiveUser
    ]), [
        ['photo_club', 'sunset_walk_01', 1, 1, 'complete', 500],
        ['photo_club', 'sunset_walk_02', 2, 1, 'partial', null]
    ]);
    const missing = report('--weekly-report', runs.slice(1));
    assert.deepEqual(missing.missingCollectionDates, [START]);
    assert.equal(missing.attribution, null);
});

test('D06 imports monitor SQLite via the CLI and reports coverage without exposing identities', (t) => {
    const env = { ...process.env };
    delete env.GROWTH_IDENTITY_KEY;
    const { write, run, database } = makeWorkspace(t, env);
    const key = randomBytes(32).toString('hex');
    const accountA = 'synthetic-subject-A';
    const accountB = 'synthetic-subject-B';
    const nextDay = '2026-10-30';
    const unknownDay = '2026-10-31';
    const event = (id) => ({
        event: 'page_view', eventVersion: 1, eventId: `evt_demo_event_${id}`,
        payload: { openid: 'untrusted-payload-field' }
    });
    const message = (id) => `[EVENT] ${JSON.stringify(event(id))}`;
    const projection = write('realtime_log_messages.jsonl', JSON.stringify({
        report_date: START, message: message(1), openid: 'untrusted-export-field'
    }));
    const monitor = path.join(path.dirname(database), 'mock monitor #.sqlite');
    python(`
import json, sqlite3, sys
with sqlite3.connect(sys.argv[1]) as db:
    db.execute("""CREATE TABLE realtime_log_messages (
        report_date TEXT, message_id TEXT, timestamp INTEGER, level INTEGER, url TEXT,
        traceid TEXT, openid TEXT, filter_msg TEXT, marker TEXT, message TEXT,
        PRIMARY KEY (report_date, message_id))""")
    db.executemany("""INSERT INTO realtime_log_messages
        (report_date, message_id, openid, message) VALUES (?, ?, ?, ?)""", json.load(sys.stdin))
`, monitor, JSON.stringify([
        [START, '01', accountA, message(1)],
        [START, '02', accountA, message(1)],
        [nextDay, '03', accountA, message(2)],
        [nextDay, '04', accountB, message(3)],
        [nextDay, '05', null, message(4)],
        [nextDay, '06', accountB, message(1)],
        [unknownDay, '07', '   ', message(5)],
        [unknownDay, '08', accountA, message(6)],
        [unknownDay, '09', accountB, message(6)],
        [unknownDay, '10', accountA, '[EVENT] {']
    ]));
    const sourceBefore = fs.readFileSync(monitor);
    const initial = run(projection);
    assert.equal(initial.status, 0, initial.stderr);
    assert.equal(JSON.parse(initial.stdout).identityCoverage.status, 'unavailable');
    const unkeyed = run(monitor, '--monitor-sqlite');
    assert.equal(unkeyed.status, 2);
    assert.match(unkeyed.stderr, /GROWTH_IDENTITY_KEY/);

    env.GROWTH_IDENTITY_KEY = key;
    const first = run(monitor, '--monitor-sqlite');
    assert.equal(first.status, 0, first.stderr);
    const report = JSON.parse(first.stdout);
    assert.equal(report.import.inserted, 5);
    assert.equal(report.import.duplicates, 4);
    assert.equal(report.import.badLines, 1);
    const { byDate, ...overall } = report.identityCoverage;
    assert.deepEqual(overall, {
        eventCount: 6, withDigest: 3, withoutDigest: 3, ratio: 0.5, status: 'partial'
    });
    assert.deepEqual(byDate[START], {
        eventCount: 1, withDigest: 1, withoutDigest: 0, ratio: 1, status: 'complete'
    });
    assert.deepEqual(byDate[nextDay], {
        eventCount: 3, withDigest: 2, withoutDigest: 1, ratio: 2 / 3, status: 'partial'
    });
    assert.deepEqual(byDate[unknownDay], {
        eventCount: 2, withDigest: 0, withoutDigest: 2, ratio: 0, status: 'unavailable'
    });
    assert.deepEqual(byDate[END], {
        eventCount: 0, withDigest: 0, withoutDigest: 0, ratio: null, status: 'unavailable'
    });
    const replay = run(monitor, '--monitor-sqlite');
    assert.equal(replay.status, 0, replay.stderr);
    assert.equal(JSON.parse(replay.stdout).import.inserted, 0);
    assert.deepEqual(JSON.parse(replay.stdout).identityCoverage, report.identityCoverage);

    const output = JSON.parse(python(`
import json, sqlite3, sys
with sqlite3.connect(sys.argv[1]) as db:
    print(json.dumps(dict(db.execute("SELECT event_key, hex(subject_digest) FROM event_identities"))))
`, database));
    const subject = (id) => output[createHash('sha256')
        .update(JSON.stringify(event(id).eventId)).digest('hex')];
    const expected = createHmac('sha256', Buffer.from(key, 'hex'))
        .update('growth-log-identity-v1\0').update(accountA).digest('hex');
    assert.equal(subject(1), expected.toUpperCase());
    assert.equal(subject(1), subject(2));
    assert.notEqual(subject(1), subject(3));
    assert.equal(subject(4), undefined);
    assert.equal(subject(6), '');
    assert.equal(fs.statSync(database).mode & 0o777, 0o600);
    for (const privateValue of [accountA, accountB, key, 'untrusted-', subject(1)]) {
        assert.ok(!first.stdout.toUpperCase().includes(privateValue.toUpperCase()));
        assert.ok(!fs.readFileSync(database).includes(privateValue));
    }
    assert.ok(!fs.readFileSync(database).includes(Buffer.from(key, 'hex')));
    assert.deepEqual(fs.readFileSync(monitor), sourceBefore);

    env.GROWTH_IDENTITY_KEY = randomBytes(32).toString('hex');
    const wrongKey = run(monitor, '--monitor-sqlite');
    assert.equal(wrongKey.status, 2);
    assert.match(wrongKey.stderr, /密钥与该 SQLite 库不匹配/);
    assert.equal(wrongKey.stdout, '');
    env.GROWTH_IDENTITY_KEY = key;
    fs.chmodSync(database, 0o644);
    const publicOutput = run(monitor, '--monitor-sqlite');
    assert.equal(publicOutput.status, 2);
    assert.match(publicOutput.stderr, /仅当前用户可访问/);
});

test('D05 rolls back the entire import if a source fails to read', (t) => {
    const { write, run } = makeWorkspace(t);
    const input = write('realtime_events.jsonl', JSON.stringify({ report_date: START, event: 'page_view' }));
    const failed = run(input, '--runs', path.dirname(input));
    assert.equal(failed.status, 1);
    assert.equal(failed.stdout, '');
    const retry = run(input);
    assert.equal(retry.status, 0, retry.stderr);
    assert.equal(JSON.parse(retry.stdout).import.inserted, 1);
});
