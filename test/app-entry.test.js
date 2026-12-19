const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const appConfig = require('../app.json');

const INDEX = 'pages/index/index';
const CHECKLIST = 'pages/checklist/checklist';
const INSTRUCTIONS = 'pages/instructions/instructions';
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const FIRST_SOURCE_KEY = 'growthFirstSource';
const SAVED_PLANS_KEY = 'savedShootingPlan';
const TUTORIAL = { channel: 'tutorial', campaign: 'sunset' };
const PHOTO_CLUB = { channel: 'photo_club', campaign: 'sunset_walk' };
const UNKNOWN = { channel: 'unknown' };
const CHANNEL_ENTRY_CLI = path.join(__dirname, '../scripts/growth-channel-entry.cjs');

function runChannelEntry(...args) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-channel-entry-'));
  const stdout = path.join(directory, 'stdout');
  const stderr = path.join(directory, 'stderr');
  const out = fs.openSync(stdout, 'w');
  const err = fs.openSync(stderr, 'w');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  try {
    const result = spawnSync(process.execPath, [CHANNEL_ENTRY_CLI, ...args], {
      env, stdio: ['ignore', out, err], timeout: 10000
    });
    assert.ifError(result.error);
    return { status: result.status, stdout: fs.readFileSync(stdout, 'utf8'), stderr: fs.readFileSync(stderr, 'utf8') };
  } finally {
    fs.closeSync(out);
    fs.closeSync(err);
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function campaignLaunch(source, sceneKey = 'sunset') {
  const generated = runChannelEntry(source.channel, source.campaign, sceneKey);
  assert.equal(generated.status, 0, generated.stderr);
  const { path, page, query, checklist } = JSON.parse(generated.stdout);
  const entryUrl = new URL(path, 'https://example.test');
  assert.equal(page, INDEX);
  assert.equal(entryUrl.pathname, `/${page}`);
  assert.equal(entryUrl.search, `?${query}`);
  assert.ok(checklist.some(item => item.includes('plan_effective_use')));
  return { path: page, scene: 1007, query: Object.fromEntries(entryUrl.searchParams) };
}

function savedPlanTap(plan) {
  return { currentTarget: { dataset: { planId: plan.id } } };
}

// miniapp-minitor 通过固定前缀取出 JSON，不要求新字段。
function parseMonitorEvent(message) {
  const prefix = '[EVENT] ';
  return message.startsWith(prefix) ? JSON.parse(message.slice(prefix.length)) : null;
}

function launchApp(t, { envVersion, onLog, storage = new Map() } = {}) {
  const events = [];
  const messages = [];
  let app;
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(console, 'info', () => {});
  t.after(() => {
    for (const key of ['App', 'Page', 'getApp', 'wx']) delete globalThis[key];
  });
  globalThis.App = (definition) => { app = definition; };
  globalThis.getApp = () => app;
  globalThis.wx = {
    getRealtimeLogManager: () => ({
      info(...args) {
        const event = parseMonitorEvent(args.join(' '));
        if (!event) return;
        assert.equal(args.length, 1);
        if (onLog) onLog();
        messages.push(args[0]);
        events.push(event);
      },
      error() {}
    }),
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    getWindowInfo: () => ({ statusBarHeight: 18 }),
    showToast() {},
    login() {}
  };
  if (envVersion !== undefined) {
    wx.getAccountInfoSync = () => ({ miniProgram: { envVersion } });
  }

  delete require.cache[require.resolve('../utils/logs/logs')];
  delete require.cache[require.resolve('../utils/events')];
  delete require.cache[require.resolve('../app')];
  require('../app');

  function loadPage(route, query) {
    let page;
    globalThis.Page = (definition) => {
      page = {
        ...definition,
        data: JSON.parse(JSON.stringify(definition.data)),
        setData(patch) { Object.assign(this.data, patch); }
      };
    };
    const file = `../${route}`;
    delete require.cache[require.resolve(file)];
    require(file);
    page.onLoad(query);
    if (page.onReady) page.onReady();
    return page;
  }

  return {
    app, events, messages, storage, loadPage,
    entries: () => events.filter(({ event }) => event === 'entry_open'),
    advance: (ms) => { now += ms; }
  };
}

test('cold launch and first foreground emit one entry and pages use the App session', (t) => {
  const { app, events, entries, loadPage } = launchApp(t);
  app.onLaunch({ path: `/${INDEX}`, scene: '1001' });
  app.onShow({ path: INDEX, scene: 1001 });
  assert.equal(entries().length, 1);
  const [entry] = entries();
  assert.deepEqual(entry.payload, {
    entryId: app.globalData.entry.entryId,
    reason: 'cold_start',
    path: INDEX,
    platformScene: 1001,
    firstSource: UNKNOWN,
    currentSource: UNKNOWN
  });

  const index = loadPage(INDEX);
  assert.equal(events.length, 1);
  index.onShow();
  loadPage(CHECKLIST).onShow();
  loadPage(INSTRUCTIONS).onShow();
  index.onShow();
  assert.equal(entries().length, 1);
  const views = events.filter(({ event }) => event === 'page_view');
  assert.deepEqual(views.map(({ page }) => page), ['index', 'checklist', 'instructions', 'index']);
  assert.ok(views.every((view) => view.sessionId === entry.sessionId && view.entryId === entry.payload.entryId));
  assert.ok(views.every((view) => view.pageInstanceId));
  assert.equal(new Set(views.map(({ pageInstanceId }) => pageInstanceId)).size, 3);
  assert.equal(views[0].pageInstanceId, views[3].pageInstanceId);
});

test('new hot entry rotates the session of an existing calculator and deduplicates repeats', (t) => {
  const { app, events, entries, loadPage, storage } = launchApp(t);
  app.onLaunch();
  app.onShow();
  const page = loadPage(INDEX);
  page.onShow();
  const view = events.at(-1);

  app.onHide();
  app.onShow({ path: CHECKLIST, scene: 1089 });
  assert.equal(entries().length, 1);

  app.onHide();
  app.onShow({ path: INDEX, scene: 1007, query: {
    shareBatch: 'demo-batch', channel: 'demo', campaign: 'x'.repeat(65), planId: [], ignored: 'private-value'
  }, shareTicket: 'test-ticket' });
  assert.deepEqual(app.globalData.entry.params, { shareBatch: 'demo-batch' });
  const warm = entries().at(-1);
  assert.equal(warm.payload.reason, 'external_entry');
  assert.notEqual(warm.sessionId, view.sessionId);
  assert.notEqual(warm.payload.entryId, view.entryId);
  page.onShow();
  assert.equal(events.at(-1).event, 'page_view');
  assert.equal(events.at(-1).sessionId, warm.sessionId);
  assert.equal(events.at(-1).pageInstanceId, view.pageInstanceId);

  const sameEntry = { path: `/${INDEX}`, scene: '1007', query: { shareBatch: 'demo-batch', channel: 'demo' } };
  app.onShow(sameEntry);
  app.onHide();
  app.onShow(sameEntry);
  assert.equal(entries().length, 2);

  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  const calculation = events.at(-1);
  assert.equal(calculation.event, 'calculate_success');
  assert.equal(calculation.sessionId, warm.sessionId);
  assert.equal(calculation.entryId, warm.payload.entryId);
  assert.equal(calculation.pageInstanceId, view.pageInstanceId);
  assert.doesNotMatch(JSON.stringify(events), /demo-batch|private-value|test-ticket/);
  assert.deepEqual([...storage.keys()].sort(), ['calculationHistory', FIRST_SOURCE_KEY, 'logs']);

  app.onHide();
  app.onShow({ ...sameEntry, query: { ...sameEntry.query, shareBatch: 'another-batch' } });
  assert.equal(entries().length, 3);
  assert.notEqual(entries().at(-1).sessionId, warm.sessionId);

  app.onHide();
  app.onShow({ scene: 1005 });
  assert.equal(entries().length, 4);
  assert.equal(entries().at(-1).payload.platformScene, 1005);
  assert.equal(entries().at(-1).payload.path, null);
});

test('D09 calculator serializes input validation and solver failures as distinct events', (t) => {
  const { app, events, messages, loadPage } = launchApp(t, { envVersion: 'develop' });
  app.onLaunch({ path: INDEX, scene: 1001 });
  const page = loadPage(INDEX);
  const input = (id, value) => page.inputChange({ currentTarget: { id }, detail: { value } });

  input('duration', '0');
  input('finalDuration', 'not-a-number');
  page.calculate();
  assert.deepEqual(events.at(-1).payload, {
    source: 'manual', providedFields: ['duration', 'finalDuration'], reason: 'invalid_value', field: 'duration'
  });
  input('duration', '1');
  page.calculate();
  assert.deepEqual(events.at(-1).payload, {
    source: 'manual', providedFields: ['duration', 'finalDuration'], reason: 'invalid_value', field: 'finalDuration'
  });

  for (const [value, reason, hint] of [
    ['600', 'invalid_interval_result', /拍摄间隔太短/],
    ['0.01', 'zero_frame_result', /张数为 0/],
    ['1e308', 'result_out_of_range', /超出范围/]
  ]) {
    input('finalDuration', value);
    page.calculate();
    assert.match(page.data.inputHint, hint);
    assert.equal(page.data.lastResult, null);
    assert.equal(page.data.history.length, 0);
    assert.deepEqual(events.at(-1).payload, {
      source: 'manual', providedFields: ['duration', 'finalDuration'], reason
    });
  }

  input('finalDuration', '10');
  page.calculate();
  assert.equal(page.data.lastResult.interval, 0.24);
  assert.equal(page.data.history.length, 1);
  assert.deepEqual(events.slice(1).map(({ event }) => event), [
    'input_validation_failed', 'input_validation_failed',
    'calculate_failed', 'calculate_failed', 'calculate_failed', 'calculate_success', 'plan_effective_use'
  ]);
  assert.doesNotMatch(messages.join('\n'), /not-a-number|1e308/);
});

test('registered pages and calculator actions emit unique versioned events within the UTF-8 budget', async (t) => {
  const { app, events, messages, loadPage } = launchApp(t, { envVersion: 'trial' });
  const { MAX_EVENT_BYTES } = require('../utils/events');
  app.onLaunch({ path: INDEX, scene: 1001 });
  app.onShow();
  const pages = appConfig.pages.map((path) => {
    const page = loadPage(path);
    page.onShow();
    return page;
  });
  const [index] = pages;
  index.onShow();
  index.calculate();
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  index.generateShareImage = () => Promise.reject(new Error('模拟错误文本'.repeat(2000)));
  await index.openShareImageActions();

  assert.deepEqual(events.map(({ event }) => event), [
    'entry_open', 'page_view', 'page_view', 'page_view', 'page_view',
    'input_validation_failed', 'calculate_success', 'share_image_failed'
  ]);
  assert.equal(new Set(events.map(({ eventId }) => eventId)).size, events.length);
  for (const event of events) {
    assert.match(event.eventId, /^evt_/);
    assert.equal(event.eventVersion, 1);
    assert.equal(event.ts, 0);
    assert.equal(event.appVersion, '1.2.0');
    assert.equal(event.environment, 'trial');
    assert.equal(event.sessionId, app.globalData.sessionId);
    assert.equal(event.entryId, app.globalData.entry.entryId);
  }
  assert.deepEqual(events[5].payload, {
    source: 'manual', providedFields: [], reason: 'insufficient_parameters'
  });
  assert.deepEqual(events[6].payload, {
    source: 'preset', sceneKey: 'sunset', presetIndex: 1,
    planId: index.data.lastResult.planId,
    providedFields: ['duration', 'finalDuration'], calculatedFields: ['interval', 'totalFrames'],
    riskWarningCount: 0, riskWarningTypes: []
  });
  assert.deepEqual(events[7].payload, { stage: 'generate' });

  index.track('calculate_conflict_resolution', {
    source: 'manual', action: 'accept', reason: 'total_frames_final_duration_conflict',
    providedFields: ['duration', 'totalFrames', 'finalDuration', 'interval', ...Array(1000).fill('totalFrames')],
    basisFields: ['duration', 'finalDuration', '模拟自由文本'.repeat(1000)],
    suggestion: '模拟自由文本'.repeat(1000),
    entryId: 'mock-injected-entry-id'
  });
  index.track('mock_unknown_event', { source: 'manual' });
  assert.equal(events.length, 9);
  assert.deepEqual(events[8].payload, {
    source: 'manual', action: 'accept', reason: 'total_frames_final_duration_conflict',
    providedFields: ['duration', 'finalDuration', 'interval', 'totalFrames'],
    basisFields: ['duration', 'finalDuration']
  });
  assert.ok(messages.every((message) => Buffer.byteLength(message, 'utf8') <= MAX_EVENT_BYTES));
  assert.doesNotMatch(messages.join('\n'), /模拟|mock-injected-entry-id/);
});

test('D10 preset display, explicit use and manual calculation join by plan ID', (t) => {
  const { app, events, messages, loadPage } = launchApp(t, { envVersion: 'develop' });
  const { MAX_EVENT_BYTES } = require('../utils/events');
  app.onLaunch({ path: INDEX, scene: 1001 });
  const page = loadPage(INDEX);
  page.onShow();
  page.usePlan();
  assert.equal(events.at(-1).event, 'page_view');

  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  assert.equal(page.data.interval, '14.40');
  assert.equal(page.data.totalFrames, 375);
  assert.deepEqual(events.slice(2).map(({ event }) => event), ['calculate_success']);
  const preset = events.at(-1);
  assert.equal(preset.payload.source, 'preset');
  assert.match(preset.payload.planId, /^plan_/);
  assert.equal(preset.payload.planId, page.data.lastResult.planId);

  page.usePlan();
  const use = events.at(-1);
  assert.equal(use.event, 'plan_effective_use');
  assert.deepEqual(use.payload, { planId: preset.payload.planId, sceneKey: 'sunset', action: 'use_plan' });
  for (const field of ['entryId', 'sessionId', 'pageInstanceId']) assert.equal(use[field], preset[field]);

  page.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '1' } });
  page.inputChange({ currentTarget: { id: 'finalDuration' }, detail: { value: '13' } });
  assert.equal(page.data.lastResult, null);
  page.usePlan();
  assert.equal(events.at(-1), use);
  page.calculate();
  assert.equal(page.data.interval, '0.18');
  assert.equal(page.data.totalFrames, 325);
  const [manual, manualUse] = events.slice(-2);
  assert.equal(manual.event, 'calculate_success');
  assert.equal(manual.payload.source, 'manual');
  assert.equal(manual.payload.planId, page.data.lastResult.planId);
  assert.notEqual(manual.payload.planId, preset.payload.planId);
  assert.equal(manualUse.event, 'plan_effective_use');
  assert.deepEqual(manualUse.payload, { planId: manual.payload.planId, sceneKey: 'sunset', action: 'calculate' });
  assert.ok(messages.every((message) => Buffer.byteLength(message, 'utf8') <= MAX_EVENT_BYTES));

  page.track('plan_effective_use', { planId: 'unstructured value', action: 'use_plan' });
  page.track('plan_effective_use', { planId: manual.payload.planId, action: 'invalid' });
  assert.equal(events.at(-1), manualUse);
});

test('D10 clipboard success keeps the copied plan and history restores its ID', (t) => {
  const legacy = { duration: 10, finalDuration: 10, frameRate: 25, interval: 2.4, totalFrames: 250 };
  const storage = new Map([['calculationHistory', [legacy]]]);
  const { app, events, loadPage } = launchApp(t, { storage });
  app.onLaunch({ path: INDEX });
  let pendingCopy;
  wx.setClipboardData = (options) => { pendingCopy = options; };
  const historyTap = (index) => ({ currentTarget: { dataset: { index } } });
  const page = loadPage(INDEX);
  const legacyId = page.data.history[0].planId;
  assert.match(legacyId, /^plan_/);
  page.applyPreset(historyTap(1));
  const presetId = page.data.lastResult.planId;
  page.copyResult();
  pendingCopy.fail();
  assert.equal(events.at(-1).event, 'calculate_success');

  page.copyResult();
  assert.match(pendingCopy.data, /拍摄间隔 14.4 秒，总张数 375 张/);
  page.applyPreset(historyTap(0));
  assert.notEqual(page.data.lastResult.planId, presetId);
  pendingCopy.success();
  assert.deepEqual(events.slice(-2).map(({ event, payload }) => [event, payload]), [
    ['copy_result', { source: 'current', planId: presetId, sceneKey: 'sunset', hasRiskWarnings: false }],
    ['plan_effective_use', { planId: presetId, sceneKey: 'sunset', action: 'copy_result' }]
  ]);

  const reopened = loadPage(INDEX);
  reopened.toggleHistory();
  reopened.loadHistory(historyTap(1));
  assert.equal(reopened.data.lastResult.planId, presetId);
  assert.equal(reopened.data.interval, '14.40');
  assert.equal(events.at(-1).event, 'history_load');
  assert.equal(events.at(-1).payload.planId, presetId);
  reopened.usePlan();
  assert.deepEqual(events.at(-1).payload, { planId: presetId, sceneKey: 'sunset', action: 'use_plan' });
  assert.equal(reopened.data.history[2].planId, legacyId);
  reopened.copyResult(historyTap(2));
  pendingCopy.success();
  assert.deepEqual(events.slice(-2).map(({ event, payload }) => [event, payload]), [
    ['copy_result', { source: 'history', planId: legacyId, hasRiskWarnings: false }],
    ['plan_effective_use', { planId: legacyId, action: 'copy_result' }]
  ]);
});

test('D10 history read recovery keeps existing records and the IDs issued during the failure', (t) => {
  const legacy = { duration: 10, finalDuration: 10, frameRate: 25, interval: 2.4, totalFrames: 250 };
  const storage = new Map([['calculationHistory', [legacy]]]);
  const { app, events, loadPage } = launchApp(t, { storage });
  app.onLaunch({ path: INDEX });
  const getStorage = wx.getStorageSync;
  wx.getStorageSync = () => { throw new Error('storage unavailable'); };
  const page = loadPage(INDEX);
  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  page.usePlan();
  const firstId = events.at(-1).payload.planId;
  assert.deepEqual(storage.get('calculationHistory'), [legacy]);

  wx.getStorageSync = getStorage;
  page.applyPreset({ currentTarget: { dataset: { index: 0 } } });
  const [, first, restored] = storage.get('calculationHistory');
  assert.equal(first.planId, firstId);
  assert.match(restored.planId, /^plan_/);
  assert.deepEqual(restored, { ...legacy, planId: restored.planId });
});

test('the monitor reads legacy and versioned event lines through the same prefix and fields', (t) => {
  const { app, events, messages, loadPage } = launchApp(t);
  app.onLaunch();
  const index = loadPage(INDEX);
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  const legacy = '[EVENT] {"event":"calculate_success","ts":0,"page":"index","appVersion":"1.2.0","sessionId":"mock-legacy","payload":{"source":"preset","presetName":"日落","riskWarningTypes":[]}}';
  const [oldEvent, newEvent] = [legacy, messages.at(-1)].map(parseMonitorEvent);
  assert.equal(oldEvent.eventVersion, undefined);
  assert.equal(oldEvent.payload.presetName, '日落');
  assert.equal(newEvent.eventVersion, 1);
  for (const field of ['event', 'ts', 'page', 'appVersion']) assert.equal(newEvent[field], oldEvent[field]);
  for (const field of ['source', 'riskWarningTypes']) assert.deepEqual(newEvent.payload[field], oldEvent.payload[field]);
  assert.equal(events[0].environment, 'unknown');
});

test('a realtime logger error does not interrupt the calculator or prevent later logging', (t) => {
  let unavailable = true;
  const { app, events, loadPage } = launchApp(t, {
    onLog() { if (unavailable) throw new Error('logger unavailable'); }
  });
  app.onLaunch();
  const index = loadPage(INDEX);
  index.onShow();
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  assert.equal(index.data.lastResult.totalFrames, 375);
  assert.equal(events.length, 0);
  unavailable = false;
  index.onShow();
  assert.equal(events[0].event, 'page_view');
  assert.equal(events[0].sessionId, app.globalData.sessionId);
});

test('ordinary return starts a fresh session at 30 minutes of background time', (t) => {
  const { app, entries, advance } = launchApp(t);
  const options = { path: INDEX, scene: 1007, query: { shareBatch: 'demo-batch' } };
  app.onLaunch(options);
  app.onShow(options);
  advance(SESSION_TIMEOUT_MS);

  app.onHide();
  advance(SESSION_TIMEOUT_MS - 1);
  app.onShow(options);
  assert.equal(entries().length, 1);

  app.onHide();
  advance(SESSION_TIMEOUT_MS - 1);
  app.onHide();
  advance(1);
  app.onShow(options);
  app.onShow(options);
  assert.equal(entries().length, 2);
  const [cold, resumed] = entries();
  assert.equal(resumed.payload.reason, 'background_timeout');
  assert.notEqual(resumed.sessionId, cold.sessionId);
  assert.notEqual(resumed.payload.entryId, cold.payload.entryId);
  assert.deepEqual(app.globalData.entry.params, {});
});

test('two channel paths keep first source across hot entries, natural returns and cold restarts', (t) => {
  const { app, entries, events, storage, advance, loadPage } = launchApp(t, { envVersion: 'develop' });
  const tutorial = { path: INDEX, scene: 1007, query: TUTORIAL };
  const club = { path: INDEX, scene: 1007, query: PHOTO_CLUB };
  app.onLaunch(tutorial);
  app.onShow(tutorial);
  assert.equal(entries().length, 1);
  assert.deepEqual(entries()[0].payload.firstSource, TUTORIAL);
  assert.deepEqual(entries()[0].payload.currentSource, TUTORIAL);
  assert.deepEqual(storage.get(FIRST_SOURCE_KEY), TUTORIAL);

  const page = loadPage(INDEX);
  app.onHide();
  app.onShow(club);
  page.onShow();
  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  assert.equal(entries().length, 2);
  const hot = entries().at(-1);
  assert.equal(hot.payload.reason, 'external_entry');
  assert.deepEqual(hot.payload.firstSource, TUTORIAL);
  assert.deepEqual(hot.payload.currentSource, PHOTO_CLUB);
  assert.equal(events.at(-1).event, 'calculate_success');
  assert.equal(events.at(-1).entryId, hot.entryId);

  app.onHide();
  app.onShow(club);
  app.onHide();
  app.onShow({ scene: 1089 });
  assert.equal(entries().length, 2);
  app.onHide();
  advance(SESSION_TIMEOUT_MS);
  app.onShow({ scene: 1089 });
  assert.equal(entries().at(-1).payload.reason, 'background_timeout');
  assert.deepEqual(entries().at(-1).payload.firstSource, TUTORIAL);
  assert.deepEqual(entries().at(-1).payload.currentSource, UNKNOWN);

  app.onLaunch({ path: INDEX, scene: 1001 });
  assert.equal(entries().at(-1).payload.reason, 'cold_start');
  assert.deepEqual(entries().at(-1).payload.firstSource, TUTORIAL);
  assert.deepEqual(entries().at(-1).payload.currentSource, UNKNOWN);
  assert.deepEqual(storage.get(FIRST_SOURCE_KEY), TUTORIAL);
});

test('bad channel parameters are unknown and an unknown first source stays recorded', (t) => {
  const { app, entries, messages, storage } = launchApp(t);
  const badQueries = [
    { channel: 'unregistered_channel', campaign: 'sunset' },
    { channel: 'tutorial', campaign: 'sunset_walk' },
    { channel: 'tutorial', campaign: 'x'.repeat(65) },
    { channel: 'tutorial', campaign: ['sunset'] },
    { channel: 'tutorial', campaign: '' },
    { channel: 'tutorial', campaign: '测试' },
    { campaign: 'sunset' },
    Object.create(TUTORIAL)
  ];
  storage.set(FIRST_SOURCE_KEY, { channel: 'tutorial', campaign: 'invalid_saved_campaign' });
  for (const query of badQueries) {
    app.onLaunch({ path: INDEX, scene: 1007, query });
    assert.deepEqual(entries().at(-1).payload.currentSource, UNKNOWN);
    assert.deepEqual(entries().at(-1).payload.firstSource, UNKNOWN);
  }
  assert.deepEqual(storage.get(FIRST_SOURCE_KEY), UNKNOWN);
  assert.doesNotMatch(messages.join('\n'), /unregistered_channel|invalid_saved_campaign|sunset_walk|测试/);

  app.onShow();
  app.onHide();
  app.onShow({ path: INDEX, scene: 1089, query: badQueries[0] });
  assert.equal(entries().length, badQueries.length);

  app.onHide();
  app.onShow({ path: INDEX, scene: 1007, query: PHOTO_CLUB });
  assert.deepEqual(entries().at(-1).payload.firstSource, UNKNOWN);
  assert.deepEqual(entries().at(-1).payload.currentSource, PHOTO_CLUB);
});

test('D17 generated tutorial and club paths lead to the same preset with distinct entry attribution', (t) => {
  const tutorial = campaignLaunch(TUTORIAL);
  const club = campaignLaunch(PHOTO_CLUB);
  const { app, entries, events, loadPage } = launchApp(t);

  for (const [options, source] of [[tutorial, TUTORIAL], [club, PHOTO_CLUB]]) {
    app.onLaunch(options);
    app.onShow(options);
    const page = loadPage(INDEX, options.query);
    page.onShow();
    const entry = entries().at(-1);
    assert.deepEqual(entry.payload.currentSource, source);
    assert.deepEqual(entry.payload.firstSource, TUTORIAL);
    assert.equal(entry.payload.sceneKey, 'sunset');
    assert.equal(page.data.selectedPreset.sceneKey, 'sunset');
    assert.equal(page.data.interval, '14.40');
    assert.equal(page.data.totalFrames, 375);
    assert.equal(events.at(-1).event, 'calculate_success');
    assert.equal(events.at(-1).entryId, entry.entryId);
    assert.ok(!events.some(event => event.entryId === entry.entryId && event.event === 'plan_effective_use'));
    page.usePlan();
    assert.equal(events.at(-1).event, 'plan_effective_use');
    assert.equal(events.at(-1).payload.sceneKey, 'sunset');
    assert.equal(events.at(-1).entryId, entry.entryId);
  }
  assert.equal(entries().length, 2);
  assert.notEqual(entries()[0].entryId, entries()[1].entryId);
});

test('D17 validates registered triples and falls back for changed links', (t) => {
  const listed = runChannelEntry('--list');
  assert.equal(listed.status, 0, listed.stderr);
  assert.deepEqual(JSON.parse(listed.stdout), [
    { ...TUTORIAL, sceneKey: 'sunset' },
    { channel: 'tutorial', campaign: 'clouds', sceneKey: 'clouds' },
    { channel: 'tutorial', campaign: 'stars', sceneKey: 'stars' },
    { ...PHOTO_CLUB, sceneKey: 'sunset' },
    { channel: 'photo_club', campaign: 'sunset_walk_01', sceneKey: 'sunset' },
    { channel: 'photo_club', campaign: 'sunset_walk_02', sceneKey: 'sunset' }
  ]);
  for (const args of [
    [], ['tutorial', 'sunset'], ['tutorial', 'sunset', 'sunset', 'extra'],
    ['unknown', 'sunset', 'sunset'], ['tutorial', 'sunset_walk', 'sunset'],
    ['tutorial', 'sunset', 'stars'], ['tutorial', 'sunset', 'manual'],
    ['tutorial', 'sunset', 'sunset&channel=photo_club'],
    ['tutorial', 'sunset', 'x'.repeat(65)]
  ]) {
    const result = runChannelEntry(...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /已登记/);
  }

  const { app, entries, loadPage } = launchApp(t);
  for (const options of [
    { path: INDEX, query: { ...TUTORIAL, sceneKey: 'stars' } },
    { path: INDEX, query: { ...TUTORIAL, sceneKey: ['sunset'] } },
    { path: INDEX, query: { ...TUTORIAL, sceneKey: 'sunset', campaign: 'sunset_walk' } },
    { path: CHECKLIST, query: { ...TUTORIAL, sceneKey: 'sunset' } }
  ]) {
    app.onLaunch(options);
    const page = loadPage(INDEX, options.query);
    page.onShow();
    assert.equal(entries().at(-1).payload.sceneKey, undefined);
    assert.equal(page.data.lastResult, null);
  }
});

test('D17 hot campaign links preserve edits until accepted and ignore stale or repeated callbacks', (t) => {
  const tutorial = campaignLaunch(TUTORIAL);
  const club = campaignLaunch(PHOTO_CLUB);
  const { app, entries, events, loadPage } = launchApp(t);
  const prompts = [];
  wx.showModal = options => prompts.push(options);
  app.onLaunch({ path: INDEX });
  const page = loadPage(INDEX);
  page.onShow();
  page.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '17.5' } });

  function open(options) {
    page.onHide();
    app.onHide();
    app.onShow(options);
    page.onShow();
  }

  open(tutorial);
  assert.match(prompts[0].title, /日落/);
  assert.equal(page.data.duration, '17.5');
  prompts[0].success({ cancel: true });
  open(tutorial);
  assert.equal(prompts.length, 1);
  assert.equal(entries().length, 2);
  assert.equal(page.data.history.length, 0);

  open(club);
  assert.equal(prompts.length, 2);
  open(tutorial);
  prompts[1].success({ confirm: true });
  assert.equal(page.data.duration, '17.5');
  assert.equal(page.data.history.length, 0);
  prompts[2].success({ confirm: true });
  assert.equal(page.data.interval, '14.40');
  assert.equal(page.data.history.length, 1);
  assert.equal(events.at(-1).entryId, entries().at(-1).entryId);
  assert.equal(events.filter(event => event.event === 'calculate_success').length, 1);
});

test('D26 club templates pair each invitation and weekly cost row with a registered sunset path', () => {
  for (const campaign of ['sunset_walk_01', 'sunset_walk_02']) {
    const generated = runChannelEntry('photo_club', campaign, 'sunset');
    assert.equal(generated.status, 0, generated.stderr);
    const { activityTemplate, query, checklist } = JSON.parse(generated.stdout);
    assert.equal(query, `channel=photo_club&campaign=${campaign}&sceneKey=sunset`);
    assert.equal(activityTemplate.campaign, campaign);
    assert.match(activityTemplate.invitation, /日落.*集合点.*扫码.*90 分钟.*15 秒/);
    assert.ok(checklist.some(item => item.includes('微信后台') && item.includes('扫码')));
    assert.deepEqual(activityTemplate.costRow, {
      week_start: 'YYYY-MM-DD', channel: 'photo_club', campaign,
      material_minutes: null, activity_minutes: null, direct_cost_fen: null
    });
  }
  for (const args of [['photo_club', 'sunset_walk_03', 'sunset'], ['photo_club', 'sunset_walk_01', 'stars'],
    ['tutorial', 'sunset_walk_02', 'sunset']]) {
    const failed = runChannelEntry(...args);
    assert.equal(failed.status, 1);
    assert.equal(failed.stdout, '');
  }
});

test('D26 repeat club visits keep the original source and link active use to each distinct entry', (t) => {
  const { app, entries, events, loadPage } = launchApp(t, { envVersion: 'trial' });
  const first = { channel: 'photo_club', campaign: 'sunset_walk_01' };
  const second = { channel: 'photo_club', campaign: 'sunset_walk_02' };
  const cold = campaignLaunch(first);
  const warm = campaignLaunch(second);
  const prompts = [];
  wx.showModal = options => prompts.push(options);
  app.onLaunch(cold);
  app.onShow(cold);
  const page = loadPage(INDEX, cold.query);
  page.onShow();
  const uses = () => events.filter(event => event.event === 'plan_effective_use');
  function checkAndUse(source, index) {
    const entry = entries()[index];
    assert.deepEqual(entry.payload.currentSource, source);
    assert.deepEqual(entry.payload.firstSource, first);
    assert.equal(entry.payload.sceneKey, 'sunset');
    assert.equal(page.data.selectedPreset.sceneKey, 'sunset');
    assert.equal(page.data.interval, '14.40');
    assert.equal(page.data.totalFrames, 375);
    assert.equal(uses().length, index);
    page.toggleDetails();
    page.usePlan();
    assert.equal(uses()[index].entryId, entry.entryId);
    assert.equal(uses()[index].payload.planId, page.data.lastResult.planId);
  }
  checkAndUse(first, 0);
  page.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '17.5' } });
  page.onHide();
  app.onHide();
  app.onShow(warm);
  app.onShow(warm);
  page.onShow();
  assert.equal(page.data.duration, '17.5');
  assert.equal(prompts.length, 1);
  prompts[0].success({ confirm: true });
  checkAndUse(second, 1);
  assert.equal(entries().length, 2);
  assert.notEqual(entries()[0].entryId, entries()[1].entryId);
  assert.equal(uses().length, 2);
  assert.notEqual(uses()[0].payload.planId, uses()[1].payload.planId);
});

test('D25 all three generated tutorial links restore the exact editable preset on cold launch', (t) => {
  const { app, entries, events, loadPage } = launchApp(t);
  const toasts = [];
  wx.showToast = options => toasts.push(options);

  for (const [sceneKey, duration, finalDuration, interval, totalFrames] of [
    ['sunset', '90.00', '15.00', '14.40', 375],
    ['clouds', '60.00', '12.00', '12.00', 300],
    ['stars', '180.00', '12.00', '36.00', 300]
  ]) {
    const source = { channel: 'tutorial', campaign: sceneKey };
    const options = campaignLaunch(source, sceneKey);
    app.onLaunch(options);
    app.onShow(options);
    const page = loadPage(INDEX, options.query);
    page.onShow();
    page.onShow();

    const entry = entries().at(-1);
    assert.deepEqual(entry.payload.currentSource, source);
    assert.deepEqual(entry.payload.firstSource, TUTORIAL);
    assert.equal(entry.payload.sceneKey, sceneKey);
    assert.equal(page.data.selectedPreset.sceneKey, sceneKey);
    assert.deepEqual(
      [page.data.duration, page.data.finalDuration, page.data.frameRate, page.data.interval, page.data.totalFrames],
      [duration, finalDuration, 25, interval, totalFrames]
    );
    assert.deepEqual(page.data.calculatedFields, {
      duration: false, finalDuration: false, interval: true, totalFrames: true
    });
    const calculations = events.filter(event => event.entryId === entry.entryId && event.event === 'calculate_success');
    assert.equal(calculations.length, 1);
    assert.equal(calculations[0].payload.sceneKey, sceneKey);
    assert.ok(!events.some(event => event.entryId === entry.entryId && event.event === 'plan_effective_use'));
  }
  assert.equal(entries().length, 3);
  assert.deepEqual(toasts, []);
});

test('D25 invalid tutorial links leave the calculator available and preserve warm edits', (t) => {
  const { app, entries, events, loadPage } = launchApp(t);
  const invalidQueries = [
    { channel: 'tutorial', campaign: 'clouds', sceneKey: 'stars' },
    { channel: 'tutorial', campaign: 'stars' },
    { channel: 'tutorial', campaign: 'retired', sceneKey: 'clouds' },
    { channel: 'tutorial', campaign: 'stars', sceneKey: ['stars'] }
  ];
  for (const query of invalidQueries) {
    app.onLaunch({ path: INDEX, query });
    const page = loadPage(INDEX, query);
    page.onShow();
    assert.equal(page.data.selectedPreset, null);
    assert.equal(page.data.lastResult, null);
    assert.equal(entries().at(-1).payload.sceneKey, undefined);
  }

  app.onLaunch({ path: INDEX });
  const page = loadPage(INDEX);
  page.onShow();
  page.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '10' } });
  page.inputChange({ currentTarget: { id: 'finalDuration' }, detail: { value: '10' } });
  for (const query of invalidQueries) {
    page.onHide();
    app.onHide();
    app.onShow({ path: INDEX, scene: 1007, query });
    page.onShow();
    assert.equal(page.data.lastResult, null);
    assert.equal(page.data.duration, '10');
    assert.equal(page.data.finalDuration, '10');
    assert.equal(page.data.history.length, 0);
  }
  page.calculate();
  assert.equal(page.data.interval, '2.40');
  assert.equal(page.data.totalFrames, 250);
  assert.equal(events.filter(event => event.event === 'calculate_success').length, 1);
});

test('D25 each instructions button switches to the calculator and runs its preset once', (t) => {
  const markup = fs.readFileSync(path.join(__dirname, `../${INSTRUCTIONS}.wxml`), 'utf8');
  assert.match(markup, /wx:for="{{tutorials}}" wx:key="sceneKey"/);
  assert.match(markup, /<button[^>]*bindtap="openTutorialScene" data-scene-key="{{item.sceneKey}}">计算{{item.name}}方案<\/button>/);
  const { app, entries, events, loadPage } = launchApp(t);
  app.onLaunch({ path: INSTRUCTIONS });
  const instructions = loadPage(INSTRUCTIONS);
  instructions.onShow();
  let calculator;
  let switches = 0;
  const toasts = [];
  wx.showToast = options => toasts.push(options);
  wx.switchTab = ({ url }) => {
    switches += 1;
    assert.equal(url, `/${INDEX}`);
    calculator ??= loadPage(INDEX);
    calculator.onShow();
  };

  const tutorials = [
    ['sunset', '日落', '14.40', 375],
    ['clouds', '云流动', '12.00', 300],
    ['stars', '星空', '36.00', 300]
  ];
  assert.deepEqual(instructions.data.tutorials.map(({ sceneKey, name }) => [sceneKey, name]),
    tutorials.map(([sceneKey, name]) => [sceneKey, name]));
  for (const [sceneKey, , interval, totalFrames] of tutorials) {
    calculator?.onHide();
    instructions.onShow();
    instructions.openTutorialScene({ currentTarget: { dataset: { sceneKey } } });
    assert.equal(calculator.data.selectedPreset.sceneKey, sceneKey);
    assert.equal(calculator.data.interval, interval);
    assert.equal(calculator.data.totalFrames, totalFrames);
    calculator.onShow();
  }
  assert.equal(switches, 3);
  assert.equal(calculator.data.history.length, 3);
  assert.equal(events.filter(event => event.event === 'calculate_success').length, 3);
  assert.equal(entries().length, 1);
  assert.deepEqual(entries()[0].payload.currentSource, UNKNOWN);
  assert.deepEqual(toasts, []);
});

test('D25 instructions tab switch can retry after failure and ignores a request from an older entry', (t) => {
  const { app, loadPage } = launchApp(t);
  app.onLaunch({ path: INDEX });
  const calculator = loadPage(INDEX);
  calculator.onShow();
  calculator.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '17.5' } });
  calculator.onHide();
  const instructions = loadPage(INSTRUCTIONS);
  const tap = sceneKey => instructions.openTutorialScene({ currentTarget: { dataset: { sceneKey } } });
  const switches = [];
  const toasts = [];
  wx.switchTab = options => switches.push(options);
  wx.showToast = options => toasts.push(options);

  tap('manual');
  assert.equal(switches.length, 0);
  tap('clouds');
  tap('sunset');
  assert.equal(switches.length, 1);
  switches[0].fail();
  calculator.onShow();
  assert.equal(calculator.data.duration, '17.5');
  assert.equal(calculator.data.history.length, 0);
  assert.match(toasts[0].title, /重试/);

  tap('clouds');
  calculator.onShow();
  assert.equal(switches.length, 2);
  assert.equal(calculator.data.interval, '12.00');
  assert.equal(calculator.data.history.length, 1);

  calculator.onHide();
  tap('sunset');
  app.onHide();
  app.onShow({ path: INDEX, scene: 1007, query: { ...TUTORIAL, sceneKey: 'stars' } });
  calculator.onShow();
  assert.equal(calculator.data.selectedPreset.sceneKey, 'clouds');
  assert.equal(calculator.data.history.length, 1);
});

test('D27 instructions only copy the previewed scene, version and feedback on confirmation', t => {
  const markup = fs.readFileSync(path.join(__dirname, `../${INSTRUCTIONS}.wxml`), 'utf8');
  assert.match(markup, /wx:if="{{feedbackDraft === null}}"[^>]*bindtap="openFeedback">使用反馈/);
  assert.match(markup, /场景：{{feedbackScene}} · 版本：v{{version}}/);
  assert.match(markup, /<textarea[^>]*aria-label="使用反馈[^>]*maxlength="{{feedbackLimit}}"[^>]*bindinput="editFeedback"/);
  assert.match(markup, /bindtap="cancelFeedback"[^>]*>取消/);
  assert.match(markup, /bindtap="copyFeedback"[^>]*>确认复制/);

  const { app, loadPage, messages, storage } = launchApp(t);
  app.onLaunch({ path: INDEX });
  const calculator = loadPage(INDEX);
  calculator.onShow();
  calculator.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  calculator.onHide();
  const page = loadPage(INSTRUCTIONS);
  page.onShow();
  const before = structuredClone(storage);
  const logCount = messages.length;
  const copies = [];
  wx.setClipboardData = options => copies.push(options);
  const text = 'D27_PRIVATE 日落间隔\n希望支持小数';
  assert.equal(page.data.feedbackDraft, null);
  page.openFeedback();
  assert.equal(page.data.feedbackScene, '日落');
  assert.equal(page.data.version, require('../utils/util').APP_VERSION);
  page.editFeedback({ detail: { value: text } });
  page.cancelFeedback();
  assert.equal(page.data.feedbackDraft, null);
  page.copyFeedback();
  page.openFeedback();
  assert.equal(page.data.feedbackDraft, '');
  page.editFeedback({ detail: { value: text } });
  assert.equal(copies.length, 0);
  page.copyFeedback();
  page.copyFeedback();
  assert.equal(copies.length, 1);
  assert.equal(copies[0].data, `延时摄影计算器 v${page.data.version}\n场景：日落\n反馈：${text}`);
  copies[0].success();
  assert.equal(page.data.feedbackDraft, null);
  assert.equal(messages.length, logCount);
  assert.deepEqual(storage, before);
  page.onHide();
  calculator.onShow();
  assert.equal(calculator.data.interval, '14.40');
  assert.doesNotMatch(JSON.stringify([messages, app.globalData, console.info.mock.calls.map(c => c.arguments)]), /D27_PRIVATE/);
});

test('D27 rejects blank and oversized input, retries at the limit and ignores late clipboard failures', t => {
  const { app, loadPage, messages } = launchApp(t);
  app.onLaunch({ path: INSTRUCTIONS });
  const page = loadPage(INSTRUCTIONS);
  page.onShow();
  page.openFeedback();
  assert.equal(page.data.feedbackScene, '未选择');
  assert.equal(page.data.feedbackLimit, 200);
  const copies = [];
  wx.setClipboardData = options => copies.push(options);
  const limit = '测'.repeat(200);
  for (const value of ['', ' \n ', limit + '试']) {
    page.editFeedback({ detail: { value } });
    page.copyFeedback();
    assert.match(page.data.feedbackStatus, /200/);
  }
  assert.equal(copies.length, 0);
  page.editFeedback({ detail: { value: limit } });
  page.copyFeedback();
  assert.ok(copies[0].data.endsWith(limit));
  copies[0].fail({ errMsg: 'D27_PRIVATE' });
  assert.match(page.data.feedbackStatus, /重试/);
  assert.equal(page.data.feedbackDraft, limit);
  page.copyFeedback();
  assert.equal(copies[1].data, copies[0].data);
  page.onHide();
  page.onShow();
  page.openFeedback();
  copies[1].fail();
  assert.equal(page.data.feedbackDraft, '');
  assert.equal(page.data.feedbackStatus, '');
  assert.doesNotMatch(JSON.stringify([messages, console.info.mock.calls.map(c => c.arguments)]), /D27_PRIVATE|测/);
});

test('D27 refreshes feedback context after scene changes, history, reset and manual entry', t => {
  const { app, loadPage } = launchApp(t);
  app.onLaunch({ path: INDEX });
  const calculator = loadPage(INDEX);
  const page = loadPage(INSTRUCTIONS);
  function checkScene(expected) {
    calculator.onHide();
    page.onShow();
    page.openFeedback();
    assert.equal(page.data.feedbackScene, expected);
    page.onHide();
    calculator.onShow();
  }
  calculator.onShow();
  calculator.data.presets.forEach(({ name }, index) => {
    calculator.applyPreset({ currentTarget: { dataset: { index } } });
    checkScene(name);
  });
  calculator.reset();
  checkScene('未选择');
  calculator.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '17.5' } });
  checkScene('手动输入');
  assert.equal(calculator.data.duration, '17.5');
  calculator.loadHistory({ currentTarget: { dataset: { index: 0 } } });
  checkScene('植物');
});

test('a source write failure preserves the earliest source in memory and retries on a new entry', (t) => {
  const { app, entries, storage, loadPage } = launchApp(t);
  const write = wx.setStorageSync;
  wx.setStorageSync = (key, value) => {
    if (key === FIRST_SOURCE_KEY) throw new Error('storage full');
    write(key, value);
  };
  app.onLaunch({ path: INDEX, scene: 1007, query: TUTORIAL });
  assert.deepEqual(entries()[0].payload.firstSource, TUTORIAL);
  assert.equal(storage.has(FIRST_SOURCE_KEY), false);
  const page = loadPage(INDEX);
  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  assert.equal(page.data.lastResult.totalFrames, 375);

  wx.setStorageSync = write;
  app.onShow();
  app.onHide();
  app.onShow({ path: INDEX, scene: 1007, query: PHOTO_CLUB });
  assert.deepEqual(entries().at(-1).payload.firstSource, TUTORIAL);
  assert.deepEqual(entries().at(-1).payload.currentSource, PHOTO_CLUB);
  assert.deepEqual(storage.get(FIRST_SOURCE_KEY), TUTORIAL);
});

test('a source read failure reports an unknown first source without overwriting storage', (t) => {
  const storage = new Map([[FIRST_SOURCE_KEY, PHOTO_CLUB]]);
  const { app, entries } = launchApp(t, { storage });
  const read = wx.getStorageSync;
  wx.getStorageSync = () => { throw new Error('storage unavailable'); };
  app.onLaunch({ path: INDEX, scene: 1007, query: TUTORIAL });
  assert.deepEqual(entries()[0].payload.firstSource, UNKNOWN);
  assert.deepEqual(entries()[0].payload.currentSource, TUTORIAL);
  assert.deepEqual(storage.get(FIRST_SOURCE_KEY), PHOTO_CLUB);

  wx.getStorageSync = read;
  app.onShow();
  app.onHide();
  app.onShow({ path: INDEX, scene: 1007, query: { channel: 'tutorial' } });
  assert.deepEqual(entries().at(-1).payload.firstSource, PHOTO_CLUB);
  assert.deepEqual(entries().at(-1).payload.currentSource, { channel: 'tutorial' });
  assert.deepEqual(storage.get(FIRST_SOURCE_KEY), PHOTO_CLUB);
});

test('D11 serialized events join the selected basis, risky result and acknowledgement', (t) => {
  const { app, events, loadPage } = launchApp(t);
  app.onLaunch({ path: INDEX, scene: 1001 });
  const page = loadPage(INDEX);
  for (const [id, value] of Object.entries({ duration: '10', finalDuration: '10', interval: '0.5' })) {
    page.inputChange({ currentTarget: { id }, detail: { value } });
  }
  page.calculate();
  const index = page.data.conflict.choices.findIndex(choice => choice.basisFields.includes('duration') &&
    choice.basisFields.includes('interval'));
  page.chooseConflictBasis({ currentTarget: { dataset: { index } } });
  page.acknowledgeRisks();
  const records = events.slice(1);
  assert.deepEqual(records.map(({ event }) => event), [
    'calculate_conflict_prompt', 'calculate_conflict_resolution', 'calculate_success',
    'plan_effective_use', 'risk_warning_display', 'risk_warning_handle'
  ]);
  assert.ok(records.every(({ payload }) => payload.planId === page.data.lastResult.planId));
  assert.deepEqual(records[1].payload.basisFields, ['duration', 'interval']);
  assert.deepEqual(records.at(-1).payload, {
    planId: page.data.lastResult.planId, action: 'acknowledge', riskWarningTypes: ['high_total_frames', 'short_interval']
  });
});

test('D13 trial cold launch links serialized share intent, open and explicit use', t => {
  const sender = launchApp(t, { envVersion: 'trial' });
  sender.app.onLaunch({ path: INDEX, scene: 1001 });
  const page = sender.loadPage(INDEX);
  page.applyPreset({ currentTarget: { dataset: { index: 3 } } });
  const card = page.onShareAppMessage();
  const intent = sender.events.at(-1);
  assert.equal(intent.event, 'share_intent');
  const url = new URL(card.path, 'https://example.invalid');
  const query = Object.fromEntries(url.searchParams);
  assert.equal(intent.payload.shareBatch, query.shareBatch);

  const receiver = launchApp(t, { envVersion: 'trial' });
  const options = { path: url.pathname.slice(1), scene: 1007, query };
  receiver.app.onLaunch(options);
  receiver.app.onShow(options);
  const opened = receiver.loadPage(options.path, query);
  opened.onShow();
  assert.equal(opened.data.selectedPreset.sceneKey, 'traffic');
  assert.deepEqual(receiver.events.map(e => e.event),
    ['entry_open', 'calculate_success', 'shared_plan_open', 'page_view']);
  const received = receiver.events[2];
  assert.equal(receiver.events[1].payload.source, 'share');
  assert.deepEqual(received.payload, {
    planId: opened.data.lastResult.planId, sceneKey: 'traffic', shareBatch: intent.payload.shareBatch
  });
  opened.usePlan();
  assert.equal(receiver.events.at(-1).payload.planId, received.payload.planId);
  assert.equal(receiver.events.at(-1).entryId, received.entryId);
});

const warmCard = {
  v: '1', sceneKey: 'sunset', shareBatch: 'share_demo_card_1', fps: '25', duration: '45', finalDuration: '15'
};

function resumeCard(app, query) {
  app.onHide();
  const options = { path: INDEX, scene: 1007, query };
  app.onShow(options);
  return options;
}

function chooseCard(page, action, entryId = page.data.pendingShare.entryId) {
  page.chooseSharedPlan({ currentTarget: { dataset: { action, entryId } } });
}

test('D14 hot share keeps drafts through repeated entry and rejection, accepts a new batch once offline', t => {
  const { app, loadPage, events, storage } = launchApp(t, { envVersion: 'trial' });
  app.onLaunch({ path: INDEX, scene: 1001 });
  const page = loadPage(INDEX);
  page.applyPreset({ currentTarget: { dataset: { index: 0 } } });
  page.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '17.5' } });
  const { pendingShare, ...draft } = structuredClone(page.data);
  const history = structuredClone(storage.get('calculationHistory'));
  const offline = t.mock.fn(() => { throw new Error('offline'); });
  wx.request = offline;
  const options = resumeCard(app, warmCard);
  page.onShow();
  const first = page.data.pendingShare;
  assert.deepEqual(first, { entryId: app.globalData.entry.entryId, interval: '7.20', totalFrames: 375 });
  app.onShow(options);
  resumeCard(app, warmCard);
  page.onShow();
  assert.deepEqual(page.data.pendingShare, first);
  chooseCard(page, 'reject');
  resumeCard(app, warmCard);
  page.onShow();
  assert.deepEqual(page.data, { ...draft, pendingShare });
  assert.deepEqual(storage.get('calculationHistory'), history);

  resumeCard(app, { ...warmCard, shareBatch: 'share_demo_card_2' });
  page.onShow();
  const second = page.data.pendingShare.entryId;
  chooseCard(page, 'accept', first.entryId);
  assert.equal(page.data.pendingShare.entryId, second);
  chooseCard(page, 'accept');
  chooseCard(page, 'accept', second);
  page.onShow();
  assert.equal(page.data.pendingShare, null);
  assert.equal(page.data.lastResult.interval, 7.2);
  assert.equal(page.data.lastResult.totalFrames, 375);
  assert.equal(storage.get('calculationHistory').length, history.length + 1);
  assert.equal(wx.request.mock.callCount(), 0);
  const opens = events.filter(e => e.event === 'shared_plan_open');
  assert.equal(opens.length, 1);
  assert.equal(opens[0].entryId, second);
  assert.equal(opens[0].payload.shareBatch, 'share_demo_card_2');
  assert.ok(!events.some(e => e.event === 'plan_effective_use'));
});

test('D14 damaged warm cards supersede pending choices and a recreated page still waits for consent', t => {
  const { app, loadPage, events } = launchApp(t);
  app.onLaunch({ path: CHECKLIST });
  loadPage(CHECKLIST).onShow();
  resumeCard(app, warmCard);
  const page = loadPage(INDEX, warmCard);
  assert.equal(page.data.lastResult, null);
  page.onShow();
  chooseCard(page, 'reject');
  page.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '10' } });
  const nextCard = { ...warmCard, shareBatch: 'share_demo_card_2' };
  resumeCard(app, nextCard);
  page.onShow();
  const first = page.data.pendingShare.entryId;
  const toast = t.mock.method(wx, 'showToast');
  for (const damage of [{ v: '2' }, { duration: '0.000001' }]) {
    resumeCard(app, { ...nextCard, ...damage });
    page.onShow();
    assert.match(toast.mock.calls.at(-1).arguments[0].title, /路径无效/);
    assert.equal(page.data.pendingShare, null);
    chooseCard(page, 'accept', first);
    assert.equal(page.data.duration, '10');
    assert.equal(page.data.history.length, 0);
  }
  assert.equal(toast.mock.callCount(), 2);
  assert.ok(!events.some(e => e.event === 'shared_plan_open'));
  page.inputChange({ currentTarget: { id: 'finalDuration' }, detail: { value: '10' } });
  page.calculate();
  assert.equal(page.data.lastResult.interval, 2.4);
});

test('D18 saves a named result and reuses it from the checklist after a cold start', t => {
  const calculator = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8');
  const checklist = fs.readFileSync(path.join(__dirname, '../pages/checklist/checklist.wxml'), 'utf8');
  assert.match(calculator, /bindtap="openPlanName"/);
  assert.match(calculator, /bindinput="editPlanName"/);
  assert.match(calculator, /bindtap="saveCurrentPlan"/);
  assert.match(checklist, /{{plan.name}}/);
  assert.match(checklist, /bindtap="reuseSavedPlan"/);

  const first = launchApp(t);
  first.app.onLaunch({ path: INDEX });
  const index = first.loadPage(INDEX);
  index.onShow();
  const list = first.loadPage(CHECKLIST);
  list.onShow();
  assert.deepEqual(list.data.savedPlans, []);
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  index.openPlanName();
  index.editPlanName({ detail: { value: '  周末日落  ' } });
  index.saveCurrentPlan();
  const expected = structuredClone(index.data.lastResult);
  assert.equal(index.data.planNameDraft, null);
  assert.deepEqual(first.events.at(-1).payload, {
    planId: expected.planId, sceneKey: 'sunset', action: 'save_plan'
  });

  const restarted = launchApp(t, { storage: new Map(JSON.parse(JSON.stringify([...first.storage]))) });
  restarted.app.onLaunch({ path: INDEX });
  const restored = restarted.loadPage(INDEX);
  restored.onShow();
  assert.equal(restored.data.lastResult, null);
  restored.onHide();
  const reopenedList = restarted.loadPage(CHECKLIST);
  reopenedList.onShow();
  const [savedPlan] = reopenedList.data.savedPlans;
  assert.equal(savedPlan.name, '周末日落');
  assert.deepEqual(savedPlan.snapshot, expected);
  const history = structuredClone(restarted.storage.get('calculationHistory'));
  wx.switchTab = ({ url }) => {
    assert.ok(appConfig.tabBar.list.some(tab => url === `/${tab.pagePath}`));
    assert.equal(url, `/${INDEX}`);
    restored.onShow();
  };
  reopenedList.reuseSavedPlan(savedPlanTap(savedPlan));
  assert.deepEqual(restored.data.lastResult, expected);
  assert.equal(restored.data.interval, '14.40');
  assert.equal(restored.data.totalFrames, 375);
  assert.equal(restored.data.selectedPreset.sceneKey, 'sunset');
  assert.equal(restarted.events.at(-1).payload.action, 'reuse_plan');
  restored.onShow();
  restored.usePlan();
  assert.deepEqual(restarted.events.filter(e => e.event === 'plan_effective_use').map(e => e.payload), [
    { planId: expected.planId, sceneKey: 'sunset', action: 'reuse_plan' },
    { planId: expected.planId, sceneKey: 'sunset', action: 'use_plan' }
  ]);
  assert.deepEqual(restarted.storage.get('calculationHistory'), history);
  assert.doesNotMatch([...first.messages, ...restarted.messages].join(' '), /周末日落/);
});

test('D18 retains the draft and previous plan through failed storage and retries', t => {
  const { app, loadPage, events, storage } = launchApp(t);
  app.onLaunch({ path: INDEX });
  const index = loadPage(INDEX);
  const list = loadPage(CHECKLIST);
  const checklist = { eventName: '测试清单', checklist: [{ type: '设备', items: [{ text: '三脚架', checked: true }] }] };
  storage.set('plannedEventChecklist', checklist);
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  index.openPlanName();
  index.editPlanName({ detail: { value: '第一次' } });
  index.saveCurrentPlan();
  const previous = structuredClone(storage.get('savedShootingPlan'));

  index.reset();
  for (const [id, value] of Object.entries({ duration: '10', finalDuration: '10', interval: '2.4', totalFrames: '251' })) {
    index.inputChange({ currentTarget: { id }, detail: { value } });
  }
  index.calculate();
  const result = structuredClone(index.data.lastResult);
  assert.equal(result.totalFrames, 251);
  const toast = t.mock.method(wx, 'showToast');
  index.openPlanName();
  index.editPlanName({ detail: { value: ' '.repeat(3) } });
  index.saveCurrentPlan();
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /计划名称/);
  index.editPlanName({ detail: { value: '重'.repeat(41) } });
  index.saveCurrentPlan();
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /计划名称/);
  index.editPlanName({ detail: { value: '第二次' } });

  const setStorage = wx.setStorageSync;
  wx.setStorageSync = (key, value) => {
    if (key === 'savedShootingPlan') throw new Error('storage unavailable');
    setStorage(key, value);
  };
  index.saveCurrentPlan();
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /保存失败/);
  assert.equal(index.data.planNameDraft, '第二次');
  assert.deepEqual(index.data.lastResult, result);
  assert.deepEqual(storage.get('savedShootingPlan'), previous);
  assert.equal(events.filter(e => e.payload.action === 'save_plan').length, 1);

  wx.setStorageSync = setStorage;
  index.saveCurrentPlan();
  index.saveCurrentPlan();
  assert.equal(events.filter(e => e.payload.action === 'save_plan').length, 2);
  assert.deepEqual(storage.get('plannedEventChecklist'), checklist);
  const getStorage = wx.getStorageSync;
  wx.getStorageSync = key => {
    if (key === 'savedShootingPlan') throw new Error('storage unavailable');
    return getStorage(key);
  };
  list.onShow();
  assert.equal(list.data.savedPlansUnavailable, true);
  assert.deepEqual(list.data.savedPlans, []);
  wx.getStorageSync = getStorage;
  list.loadSavedPlans();
  assert.equal(list.data.savedPlansUnavailable, false);
  const [savedPlan] = list.data.savedPlans;
  assert.equal(savedPlan.name, '第二次');
  assert.deepEqual(savedPlan.snapshot, result);

  wx.switchTab = ({ fail }) => fail();
  index.reset();
  list.reuseSavedPlan(savedPlanTap(savedPlan));
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /未能打开/);
  index.onShow();
  assert.equal(index.data.lastResult, null);

  wx.switchTab = () => index.onShow();
  list.reuseSavedPlan(savedPlanTap(savedPlan));
  assert.deepEqual(index.data.lastResult, result);
  assert.equal(index.data.totalFrames, 251);
  storage.set('savedShootingPlan', { ...storage.get('savedShootingPlan'), schemaVersion: 99 });
  list.onShow();
  assert.equal(list.data.savedPlansUnavailable, true);
  assert.deepEqual(list.data.savedPlans, []);
});

test('D19 migrates through the checklist tab and preserves calculator history and the saved result', t => {
  const markup = fs.readFileSync(path.join(__dirname, '../pages/checklist/checklist.wxml'), 'utf8');
  assert.match(markup, /bindtap="retryChecklistStorage"/);
  assert.match(markup, /value="{{eventName}}" bindinput="eventNameChange"/);
  const first = launchApp(t);
  first.app.onLaunch({ path: INDEX });
  const calculator = first.loadPage(INDEX);
  calculator.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  calculator.openPlanName();
  calculator.editPlanName({ detail: { value: '试拍参数' } });
  calculator.saveCurrentPlan();
  first.storage.set('plannedEventChecklist', {
    eventName: '测试活动',
    eventDate: '2026-12-12',
    checklist: [{ type: '设备', items: [{ text: '备用电池', checked: true }] }]
  });
  const history = structuredClone(first.storage.get('calculationHistory'));
  const saved = structuredClone(first.storage.get('savedShootingPlan'));
  assert.ok(history.length);
  assert.ok(saved);

  const restarted = launchApp(t, { storage: structuredClone(first.storage) });
  restarted.app.onLaunch({ path: INDEX });
  const checklist = restarted.loadPage(CHECKLIST);
  checklist.onShow();
  assert.equal(checklist.data.eventName, '测试活动');
  assert.equal(checklist.data.eventDate, '2026-12-12');
  assert.deepEqual(checklist.data.checklist[0].items, [{ text: '备用电池', checked: true }]);
  assert.deepEqual(checklist.data.savedPlans, saved.plans);
  assert.equal(restarted.storage.get('plannedEventChecklistMigrated'), true);
  assert.deepEqual(restarted.storage.get('calculationHistory'), history);
  assert.deepEqual(restarted.storage.get('savedShootingPlan'), saved);
  assert.doesNotMatch(restarted.messages.join(' '), /测试活动|备用电池/);
});

test('D20 saves separate plans, persists name and date edits, and deletes only the confirmed plan', t => {
  const markup = fs.readFileSync(path.join(__dirname, '../pages/checklist/checklist.wxml'), 'utf8');
  assert.match(markup, /wx:for="{{savedPlans}}"[^>]+wx:key="id"/);
  assert.match(markup, /mode="date"[^>]+bindchange="editSavedPlanDate"/);
  assert.match(markup, /bindtap="saveSavedPlanEdit"/);
  for (const handler of ['reuseSavedPlan', 'editSavedPlan', 'confirmDeleteSavedPlan']) {
    assert.ok(markup.includes('data-plan-id="{{plan.id}}" bindtap="' + handler + '"'));
  }

  const first = launchApp(t);
  first.app.onLaunch({ path: INDEX });
  const index = first.loadPage(INDEX);
  for (const preset of [1, 0]) {
    index.applyPreset({ currentTarget: { dataset: { index: preset } } });
    index.openPlanName();
    index.editPlanName({ detail: { value: '周末试拍' } });
    index.saveCurrentPlan();
  }
  const list = first.loadPage(CHECKLIST);
  list.onShow();
  const [clouds, sunset] = list.data.savedPlans;
  assert.equal(list.data.savedPlans.length, 2);
  assert.notEqual(clouds.id, sunset.id);
  assert.deepEqual([clouds.snapshot.interval, sunset.snapshot.interval], [12, 14.4]);
  list.editSavedPlan(savedPlanTap(sunset));
  list.editSavedPlanName({ detail: { value: ' 周末日落 ' } });
  list.editSavedPlanDate({ detail: { value: '2026-12-14' } });
  list.saveSavedPlanEdit();
  assert.equal(list.data.planDraft, null);
  const updatedSunset = { ...sunset, name: '周末日落', date: '2026-12-14' };
  assert.deepEqual(list.data.savedPlans, [clouds, updatedSunset]);
  assert.doesNotMatch(first.messages.join(' '), /周末试拍|周末日落|2026-12-14/);

  const reopened = launchApp(t, { storage: structuredClone(first.storage) });
  reopened.app.onLaunch({ path: INDEX });
  const restoredList = reopened.loadPage(CHECKLIST);
  restoredList.onShow();
  assert.deepEqual(restoredList.data.savedPlans, [clouds, updatedSunset]);
  const calculator = reopened.loadPage(INDEX);
  wx.switchTab = ({ url }) => {
    assert.equal(url, `/${INDEX}`);
    calculator.onShow();
  };
  restoredList.reuseSavedPlan(savedPlanTap(updatedSunset));
  assert.deepEqual(calculator.data.lastResult, sunset.snapshot);

  restoredList.onShow();
  wx.showModal = ({ content, success }) => {
    assert.match(content, /周末日落/);
    success({ confirm: false, cancel: true });
  };
  restoredList.confirmDeleteSavedPlan(savedPlanTap(updatedSunset));
  assert.deepEqual(restoredList.data.savedPlans, [clouds, updatedSunset]);
  wx.showModal = ({ success }) => success({ confirm: true });
  restoredList.confirmDeleteSavedPlan(savedPlanTap(updatedSunset));
  assert.deepEqual(restoredList.data.savedPlans, [clouds]);
  assert.deepEqual(reopened.storage.get('calculationHistory'), first.storage.get('calculationHistory'));

  const restarted = launchApp(t, { storage: structuredClone(reopened.storage) });
  restarted.app.onLaunch({ path: INDEX });
  const restartedList = restarted.loadPage(CHECKLIST);
  restartedList.onShow();
  assert.deepEqual(restartedList.data.savedPlans, [clouds]);
});

test('D20 reads a D18 plan without rewriting storage and preserves it when adding or editing plans', t => {
  const { app, loadPage, storage } = launchApp(t);
  app.onLaunch({ path: INDEX });
  const index = loadPage(INDEX);
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  const legacy = { schemaVersion: 1, name: '旧拍摄方案', snapshot: structuredClone(index.data.lastResult) };
  storage.set(SAVED_PLANS_KEY, legacy);
  const list = loadPage(CHECKLIST);
  list.onShow();
  const [oldPlan] = list.data.savedPlans;
  assert.equal(oldPlan.name, legacy.name);
  assert.equal(oldPlan.date, '');
  assert.deepEqual(oldPlan.snapshot, legacy.snapshot);
  assert.deepEqual(storage.get(SAVED_PLANS_KEY), legacy);

  index.openPlanName();
  index.editPlanName({ detail: { value: legacy.name } });
  index.saveCurrentPlan();
  list.onShow();
  const [newPlan, retainedPlan] = list.data.savedPlans;
  assert.notEqual(newPlan.id, oldPlan.id);
  assert.deepEqual(newPlan.snapshot, oldPlan.snapshot);
  assert.deepEqual(retainedPlan, oldPlan);
  list.editSavedPlan(savedPlanTap(oldPlan));
  list.editSavedPlanDate({ detail: { value: '2028-02-29' } });
  list.saveSavedPlanEdit();
  list.editSavedPlan(savedPlanTap(oldPlan));
  list.clearSavedPlanDate();
  list.saveSavedPlanEdit();
  assert.deepEqual(storage.get(SAVED_PLANS_KEY).plans, [newPlan, oldPlan]);
});

test('D20 retains edits on storage failure and refuses to overwrite unreadable plan data', t => {
  const { app, loadPage, storage } = launchApp(t);
  app.onLaunch({ path: INDEX });
  const index = loadPage(INDEX);
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  index.openPlanName();
  index.editPlanName({ detail: { value: '测试计划' } });
  index.saveCurrentPlan();
  const list = loadPage(CHECKLIST);
  list.onShow();
  const [plan] = list.data.savedPlans;
  const previous = structuredClone(storage.get(SAVED_PLANS_KEY));
  const toast = t.mock.method(wx, 'showToast');
  list.editSavedPlan(savedPlanTap(plan));
  list.editSavedPlanName({ detail: { value: '  ' } });
  list.saveSavedPlanEdit();
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /计划名称/);
  list.editSavedPlanName({ detail: { value: '改期试拍' } });
  list.editSavedPlanDate({ detail: { value: '2027-02-29' } });
  list.saveSavedPlanEdit();
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /有效日期/);
  list.editSavedPlanDate({ detail: { value: '2026-12-15' } });

  const setStorage = wx.setStorageSync;
  wx.setStorageSync = (key, value) => {
    if (key === SAVED_PLANS_KEY) throw new Error('simulated write failure');
    setStorage(key, value);
  };
  list.saveSavedPlanEdit();
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /保存失败/);
  assert.deepEqual(list.data.planDraft, { id: plan.id, name: '改期试拍', date: '2026-12-15' });
  assert.deepEqual(storage.get(SAVED_PLANS_KEY), previous);
  wx.setStorageSync = setStorage;
  list.saveSavedPlanEdit();
  assert.equal(list.data.savedPlans[0].name, '改期试拍');
  list.editSavedPlan(savedPlanTap(plan));
  list.editSavedPlanName({ detail: { value: '放弃的草稿' } });
  list.cancelSavedPlanEdit();
  assert.equal(list.data.savedPlans[0].name, '改期试拍');

  wx.showModal = ({ success }) => success({ confirm: true });
  wx.setStorageSync = () => { throw new Error('simulated delete failure'); };
  list.confirmDeleteSavedPlan(savedPlanTap(plan));
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /删除失败/);
  assert.equal(list.data.savedPlans.length, 1);
  wx.setStorageSync = setStorage;
  list.confirmDeleteSavedPlan(savedPlanTap(plan));
  assert.deepEqual(list.data.savedPlans, []);
  assert.deepEqual(storage.get(SAVED_PLANS_KEY).plans, []);

  const damaged = { schemaVersion: 2, plans: [plan, plan] };
  storage.set(SAVED_PLANS_KEY, damaged);
  list.onShow();
  assert.equal(list.data.savedPlansUnavailable, true);
  index.openPlanName();
  index.editPlanName({ detail: { value: '保留草稿' } });
  index.saveCurrentPlan();
  assert.equal(index.data.planNameDraft, '保留草稿');
  assert.deepEqual(storage.get(SAVED_PLANS_KEY), damaged);
});

test('D21 creates phone and camera checklists and persists independent item changes', t => {
  const markup = fs.readFileSync(path.join(__dirname, '../pages/checklist/checklist.wxml'), 'utf8');
  for (const handler of ['toggleDeviceChecklist', 'selectDeviceTemplate', 'editDeviceItem',
    'addDeviceItem', 'toggleDeviceItem', 'deleteDeviceItem']) {
    assert.match(markup, new RegExp(`bind(?:tap|input)="${handler}"`));
  }
  assert.match(markup, /wx:for="{{plan.deviceChecklist.items}}"[^>]+wx:key="id"/);

  const first = launchApp(t);
  first.app.onLaunch({ path: INDEX });
  const index = first.loadPage(INDEX);
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  for (const name of ['手机试拍', '相机试拍']) {
    index.openPlanName();
    index.editPlanName({ detail: { value: name } });
    index.saveCurrentPlan();
  }
  const list = first.loadPage(CHECKLIST);
  list.onShow();
  const [camera, phone] = list.data.savedPlans;
  assert.equal(camera.snapshot.planId, phone.snapshot.planId);
  assert.notEqual(camera.id, phone.id);
  const tap = (plan, fields = {}) => ({ currentTarget: { dataset: { planId: plan.id, ...fields } } });

  list.toggleDeviceChecklist(tap(camera));
  list.selectDeviceTemplate(tap(camera, { device: 'camera' }));
  const cameraChecklist = structuredClone(list.data.savedPlans[0].deviceChecklist);
  assert.equal(cameraChecklist.device, 'camera');
  assert.ok(cameraChecklist.items.some(item => /存储卡/.test(item.text)));
  assert.equal(list.data.savedPlans[1].deviceChecklist, undefined);

  list.toggleDeviceChecklist(tap(phone));
  list.selectDeviceTemplate(tap(phone, { device: 'phone' }));
  const phoneChecklist = structuredClone(list.data.savedPlans[1].deviceChecklist);
  assert.equal(phoneChecklist.device, 'phone');
  assert.ok(phoneChecklist.items.some(item => /手机夹/.test(item.text)));
  assert.ok([cameraChecklist, phoneChecklist].every(checklist => checklist.items.every(item => !item.checked)));
  const [firstItem, secondItem] = phoneChecklist.items;
  list.toggleDeviceItem(tap(phone, { itemId: firstItem.id }));
  list.editDeviceItem({ detail: { value: '  手机防雨套  ' } });
  list.addDeviceItem(tap(phone));
  assert.equal(list.data.deviceItemText, '');
  const edited = list.data.savedPlans[1].deviceChecklist;
  const added = edited.items.at(-1);
  assert.deepEqual(added, { id: added.id, text: '手机防雨套', checked: false });
  list.selectDeviceTemplate(tap(phone, { device: 'camera' }));
  assert.deepEqual(list.data.savedPlans[1].deviceChecklist, edited);

  const deletion = tap(phone, { itemId: secondItem.id });
  wx.showModal = ({ success }) => success({ confirm: false });
  list.deleteDeviceItem(deletion);
  assert.deepEqual(list.data.savedPlans[1].deviceChecklist, edited);
  wx.showModal = ({ success }) => success({ confirm: true });
  list.deleteDeviceItem(deletion);
  const expectedPhone = {
    device: 'phone',
    items: [{ ...firstItem, checked: true }, ...phoneChecklist.items.slice(2), added]
  };
  assert.deepEqual(list.data.savedPlans[1].deviceChecklist, expectedPhone);
  assert.deepEqual(list.data.savedPlans[0].deviceChecklist, cameraChecklist);

  list.editSavedPlan(tap(phone));
  list.editSavedPlanName({ detail: { value: '手机复拍' } });
  list.saveSavedPlanEdit();
  const reopened = launchApp(t, { storage: structuredClone(first.storage) });
  reopened.app.onLaunch({ path: INDEX });
  const restored = reopened.loadPage(CHECKLIST);
  restored.onShow();
  assert.deepEqual(restored.data.savedPlans, [
    { ...camera, deviceChecklist: cameraChecklist },
    { ...phone, name: '手机复拍', deviceChecklist: expectedPhone }
  ]);
  assert.doesNotMatch(first.messages.join(' '), /手机防雨套/);
});

test('D21 retains a legacy plan and a pending item through storage failures', t => {
  const first = launchApp(t);
  first.app.onLaunch({ path: INDEX });
  const index = first.loadPage(INDEX);
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  const legacy = { schemaVersion: 1, name: '旧方案', snapshot: index.data.lastResult };
  const legacyChecklist = {
    eventName: '旧活动',
    checklist: [{ type: '设备', items: [{ text: '备用电池', checked: true }] }]
  };
  first.storage.set(SAVED_PLANS_KEY, legacy);
  first.storage.set('plannedEventChecklist', legacyChecklist);
  const list = first.loadPage(CHECKLIST);
  list.onShow();
  const [plan] = list.data.savedPlans;
  const tap = fields => ({ currentTarget: { dataset: { planId: plan.id, ...fields } } });
  const template = tap({ device: 'camera' });
  const toast = t.mock.method(wx, 'showToast');
  list.toggleDeviceChecklist(tap());

  const write = wx.setStorageSync;
  const failWrite = (key, value) => {
    if (key === SAVED_PLANS_KEY) throw new Error('simulated write failure');
    write(key, value);
  };
  wx.setStorageSync = failWrite;
  list.selectDeviceTemplate(template);
  assert.deepEqual(first.storage.get(SAVED_PLANS_KEY), legacy);
  assert.equal(list.data.savedPlans[0].deviceChecklist, undefined);
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /保存失败/);

  wx.setStorageSync = write;
  list.selectDeviceTemplate(template);
  const stored = structuredClone(first.storage.get(SAVED_PLANS_KEY));
  assert.equal(stored.schemaVersion, 2);
  assert.deepEqual(stored.plans[0].snapshot, legacy.snapshot);
  list.editDeviceItem({ detail: { value: '后备电源' } });
  wx.setStorageSync = failWrite;
  list.addDeviceItem(tap());
  list.toggleDeviceItem(tap({ itemId: stored.plans[0].deviceChecklist.items[0].id }));
  assert.equal(list.data.deviceItemText, '后备电源');
  assert.deepEqual(list.data.savedPlans, stored.plans);
  assert.deepEqual(first.storage.get(SAVED_PLANS_KEY), stored);
  wx.setStorageSync = write;
  list.addDeviceItem(tap());
  assert.equal(list.data.savedPlans[0].deviceChecklist.items.at(-1).text, '后备电源');
  assert.equal(list.data.deviceItemText, '');

  wx.showModal = ({ success }) => success({ confirm: true });
  for (const { id } of list.data.savedPlans[0].deviceChecklist.items) {
    list.deleteDeviceItem(tap({ itemId: id }));
  }
  assert.deepEqual(list.data.savedPlans[0].deviceChecklist, { device: 'camera', items: [] });
  assert.deepEqual(first.storage.get('plannedEventChecklist'), legacyChecklist);
  assert.deepEqual(first.storage.get('shootingChecklistPlan').checklist, legacyChecklist.checklist);

  const reopened = launchApp(t, { storage: structuredClone(first.storage) });
  reopened.app.onLaunch({ path: INDEX });
  const restored = reopened.loadPage(CHECKLIST);
  restored.onShow();
  restored.toggleDeviceChecklist(tap());
  restored.selectDeviceTemplate(template);
  assert.deepEqual(restored.data.savedPlans[0], { ...plan, deviceChecklist: { device: 'camera', items: [] } });
});

test('D22 copies a recent sunset plan and saves an independent recalculation across restart', t => {
  const markup = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8');
  assert.match(markup, /wx:for="{{recentPlans}}"[^>]+wx:key="id"/);
  for (const handler of ['copyRecentPlan', 'recalculateRecentPlan', 'saveRecalculatedPlan']) {
    assert.match(markup, new RegExp(`bindtap="${handler}"`));
  }

  const first = launchApp(t);
  first.app.onLaunch({ path: INDEX });
  const index = first.loadPage(INDEX);
  index.onShow();
  assert.deepEqual(index.data.recentPlans, []);
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  index.openPlanName();
  index.editPlanName({ detail: { value: '周末日落' } });
  index.saveCurrentPlan();
  const [sunset] = index.data.recentPlans;
  assert.deepEqual(sunset, { id: sunset.id, name: '周末日落', date: '', interval: 14.4, totalFrames: 375 });

  const list = first.loadPage(CHECKLIST);
  list.onShow();
  list.editSavedPlan(savedPlanTap(sunset));
  list.editSavedPlanDate({ detail: { value: '2026-12-14' } });
  list.saveSavedPlanEdit();
  const tap = (plan, fields) => ({ currentTarget: { dataset: { planId: plan.id, ...fields } } });
  list.toggleDeviceChecklist(tap(sunset));
  list.selectDeviceTemplate(tap(sunset, { device: 'camera' }));
  list.editDeviceItem({ detail: { value: '相机防雨套' } });
  list.addDeviceItem(tap(sunset));
  const firstItem = list.data.savedPlans[0].deviceChecklist.items[0];
  list.toggleDeviceItem(tap(sunset, { itemId: firstItem.id }));
  const original = structuredClone(list.data.savedPlans[0]);

  index.onShow();
  assert.equal(index.data.recentPlans[0].date, '2026-12-14');
  const history = structuredClone(first.storage.get('calculationHistory'));
  index.copyRecentPlan(savedPlanTap(sunset));
  const { plans: [copy, retained] } = first.storage.get(SAVED_PLANS_KEY);
  assert.notEqual(copy.id, original.id);
  assert.deepEqual(retained, original);
  assert.equal(copy.name, '周末日落（重拍）');
  assert.equal(copy.date, '');
  assert.deepEqual(copy.snapshot, original.snapshot);
  assert.equal(copy.deviceChecklist.device, 'camera');
  assert.deepEqual(copy.deviceChecklist.items.map(item => item.text), original.deviceChecklist.items.map(item => item.text));
  assert.ok(copy.deviceChecklist.items.every((item, i) => !item.checked && item.id !== original.deviceChecklist.items[i].id));
  assert.deepEqual(first.storage.get('calculationHistory'), history);
  assert.deepEqual(first.events.at(-1).payload, {
    planId: original.snapshot.planId, sceneKey: 'sunset', action: 'reuse_plan'
  });

  index.recalculateRecentPlan(savedPlanTap(index.data.recentPlans[0]));
  assert.equal(index.data.duration, '90');
  assert.equal(index.data.finalDuration, '15');
  assert.equal(index.data.interval, '');
  assert.equal(index.data.planBeingRecalculated.id, copy.id);
  index.saveRecalculatedPlan();
  index.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '120' } });
  index.calculate();
  assert.equal(index.data.interval, '19.20');
  assert.equal(index.data.totalFrames, 375);
  assert.equal(index.data.lastResult.sceneKey, 'sunset');
  assert.deepEqual(first.storage.get(SAVED_PLANS_KEY).plans, [copy, original]);
  index.saveRecalculatedPlan();
  assert.notEqual(index.data.lastResult.planId, original.snapshot.planId);

  const restarted = launchApp(t, { storage: structuredClone(first.storage) });
  restarted.app.onLaunch({ path: INDEX });
  const home = restarted.loadPage(INDEX);
  home.onShow();
  assert.deepEqual(home.data.recentPlans.map(({ id, interval }) => [id, interval]), [
    [copy.id, 19.2], [original.id, 14.4]
  ]);
  const reopened = restarted.loadPage(CHECKLIST);
  reopened.onShow();
  const [updated, unchanged] = reopened.data.savedPlans;
  assert.deepEqual(updated, { ...copy, snapshot: index.data.lastResult });
  assert.deepEqual(unchanged, original);
  const copiedItem = updated.deviceChecklist.items[1];
  reopened.toggleDeviceChecklist(tap(updated));
  reopened.toggleDeviceItem(tap(updated, { itemId: copiedItem.id }));
  assert.equal(reopened.data.savedPlans[0].deviceChecklist.items[1].checked, true);
  assert.deepEqual(reopened.data.savedPlans[1], original);
  assert.doesNotMatch([...first.messages, ...restarted.messages].join(' '), /周末日落|相机防雨套/);
});

test('D22 reuses exact saved inputs and limits the recent list while supporting legacy plans', t => {
  const { app, loadPage, storage } = launchApp(t);
  app.onLaunch({ path: INDEX });
  const index = loadPage(INDEX);
  for (const [id, value] of Object.entries({ duration: '17.542', interval: '2.3456' })) {
    index.inputChange({ currentTarget: { id }, detail: { value } });
  }
  index.calculate();
  const snapshot = structuredClone(index.data.lastResult);
  const legacy = { schemaVersion: 1, name: '旧计划', snapshot };
  storage.set(SAVED_PLANS_KEY, legacy);
  index.onShow();
  assert.deepEqual(storage.get(SAVED_PLANS_KEY), legacy);
  index.recalculateRecentPlan(savedPlanTap(index.data.recentPlans[0]));
  assert.equal(index.data.duration, '17.542');
  assert.equal(index.data.interval, '2.3456');
  assert.equal(index.data.finalDuration, '');
  index.calculate();
  assert.deepEqual(index.data.lastResult, { ...snapshot, planId: index.data.lastResult.planId });
  index.leavePlanRecalculation();
  index.saveRecalculatedPlan();
  assert.deepEqual(storage.get(SAVED_PLANS_KEY), legacy);

  const [original] = index.data.recentPlans;
  for (let i = 0; i < 4; i++) index.copyRecentPlan(savedPlanTap(original));
  const stored = storage.get(SAVED_PLANS_KEY);
  assert.equal(stored.schemaVersion, 2);
  assert.equal(stored.plans.length, 5);
  assert.deepEqual(stored.plans.at(-1), { id: original.id, name: legacy.name, date: '', snapshot });
  assert.deepEqual(index.data.recentPlans.map(plan => plan.id), stored.plans.slice(0, 3).map(plan => plan.id));
});

test('D22 handles storage failures, deletion during editing and switching to a preset', t => {
  const { app, loadPage, storage, events } = launchApp(t);
  app.onLaunch({ path: INDEX });
  const index = loadPage(INDEX);
  index.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  index.openPlanName();
  index.editPlanName({ detail: { value: '日落试拍' } });
  index.saveCurrentPlan();
  const [plan] = index.data.recentPlans;
  const firstRecord = structuredClone(storage.get(SAVED_PLANS_KEY));
  const toast = t.mock.method(wx, 'showToast');
  const getStorage = wx.getStorageSync;
  const setStorage = wx.setStorageSync;
  wx.getStorageSync = key => {
    if (key === SAVED_PLANS_KEY) throw new Error('simulated read failure');
    return getStorage(key);
  };
  index.onShow();
  assert.equal(index.data.recentPlansUnavailable, true);
  assert.deepEqual(index.data.recentPlans, []);
  wx.getStorageSync = getStorage;
  index.loadRecentPlans();
  assert.equal(index.data.recentPlansUnavailable, false);

  wx.setStorageSync = (key, value) => {
    if (key === SAVED_PLANS_KEY) throw new Error('simulated write failure');
    setStorage(key, value);
  };
  index.copyRecentPlan(savedPlanTap(plan));
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /复制失败/);
  assert.deepEqual(storage.get(SAVED_PLANS_KEY), firstRecord);
  assert.equal(events.filter(e => e.payload.action === 'reuse_plan').length, 0);

  index.recalculateRecentPlan(savedPlanTap(plan));
  index.applyPreset({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(index.data.planBeingRecalculated, null);
  index.saveRecalculatedPlan();
  assert.deepEqual(storage.get(SAVED_PLANS_KEY), firstRecord);
  index.recalculateRecentPlan(savedPlanTap(plan));
  index.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '105' } });
  index.calculate();
  const recalculated = index.data.lastResult;
  index.saveRecalculatedPlan();
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /保存失败/);
  assert.equal(index.data.planBeingRecalculated.id, plan.id);
  assert.deepEqual(index.data.lastResult, recalculated);
  assert.deepEqual(storage.get(SAVED_PLANS_KEY), firstRecord);
  wx.setStorageSync = setStorage;
  index.saveRecalculatedPlan();
  assert.deepEqual(storage.get(SAVED_PLANS_KEY).plans[0].snapshot, recalculated);

  index.recalculateRecentPlan(savedPlanTap(plan));
  index.calculate();
  const checklist = loadPage(CHECKLIST);
  checklist.onShow();
  wx.showModal = ({ success }) => success({ confirm: true });
  checklist.confirmDeleteSavedPlan(savedPlanTap(plan));
  index.onShow();
  index.saveRecalculatedPlan();
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /已删除/);
  assert.equal(index.data.planBeingRecalculated, null);
  assert.ok(index.data.lastResult);
  index.copyRecentPlan(savedPlanTap(plan));
  assert.match(toast.mock.calls.at(-1).arguments[0].title, /已删除/);
  assert.deepEqual(storage.get(SAVED_PLANS_KEY).plans, []);
});
