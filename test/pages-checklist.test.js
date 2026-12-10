const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');

const pagePath = path.resolve(__dirname, '../pages/checklist/checklist.js');
const logsPath = path.resolve(__dirname, '../utils/logs/logs.js');
const LEGACY_KEY = 'plannedEventChecklist';
const PLAN_KEY = 'shootingChecklistPlan';
const MIGRATED_KEY = 'plannedEventChecklistMigrated';
const LEGACY_CHECKLIST = {
  eventName: '日落试拍',
  eventDate: '2026-12-12',
  checklist: [{ type: '设备', items: [{ text: '备用电池', checked: true }] }]
};

function loadChecklistPage(initialStorage) {
  delete require.cache[pagePath];
  delete require.cache[logsPath];

  let pageConfig;
  const storage = Object.assign({}, initialStorage);
  const toastCalls = [];

  global.wx = {
    getRealtimeLogManager: () => null,
    getWindowInfo: () => ({ statusBarHeight: 20 }),
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => {
      storage[key] = value;
    },
    removeStorageSync: (key) => {
      delete storage[key];
    },
    showToast: (options) => {
      toastCalls.push(options);
    },
    showModal: () => {}
  };
  global.Page = (config) => {
    pageConfig = config;
  };

  require(pagePath);

  return Object.assign({}, pageConfig, {
    data: JSON.parse(JSON.stringify(pageConfig.data)),
    setData(patch, callback) {
      Object.keys(patch).forEach((key) => {
        this.data[key] = patch[key];
      });
      if (callback) {
        callback();
      }
    },
    _storage: storage,
    _toastCalls: toastCalls
  });
}

test('D19 falls back to defaults when legacy data is unreadable as a checklist', () => {
  for (const stored of [null, 'broken', { eventName: {}, eventDate: 20261212, checklist: 'broken' }]) {
    const page = loadChecklistPage({
      [LEGACY_KEY]: stored
    });

    page.onLoad();

    assert.equal(page.data.eventName, '');
    assert.equal(page.data.eventDate, '');
    assert.ok(Array.isArray(page.data.checklist));
    assert.ok(page.data.checklist.length > 0);
    assert.deepEqual(page.data.categoryNames, page.data.checklist.map((group) => group.type));
    assert.equal(page.data.selectedCategoryIndex, 0);
    assert.equal(page.data.selectedCategoryName, page.data.categoryNames[0]);
    assert.equal(page._storage[PLAN_KEY], undefined);
    assert.equal(page._storage[MIGRATED_KEY], undefined);
    assert.deepEqual(page._storage[LEGACY_KEY], stored);
  }
});

test('D19 normalizes invalid groups and items while migrating usable legacy data', () => {
  const page = loadChecklistPage({
    plannedEventChecklist: {
      eventName: 'Sunset',
      eventDate: '2026-06-01',
      checklist: [
        null,
        {
          type: '自定义',
          items: null
        },
        {
          type: '有效分类',
          items: [
            null,
            { text: '  带三脚架  ', checked: 1 },
            { text: '   ', checked: true }
          ]
        }
      ]
    }
  });

  page.onLoad();

  assert.equal(page.data.eventName, 'Sunset');
  assert.equal(page.data.eventDate, '2026-06-01');
  assert.deepEqual(page.data.checklist[0].items, []);
  assert.deepEqual(page.data.checklist[1], {
    type: '自定义',
    items: [],
    isEmpty: true
  });
  assert.deepEqual(page.data.checklist[2], {
    type: '有效分类',
    items: [
      {
        text: '带三脚架',
        checked: true
      }
    ],
    isEmpty: false
  });
  assert.equal(page._storage[MIGRATED_KEY], true);
  assert.deepEqual(page._storage[PLAN_KEY].checklist[2], {
    type: '有效分类',
    items: [{ text: '带三脚架', checked: true }]
  });
});

test('D19 writes and verifies the plan before recording migration and retries a partial write', () => {
  const page = loadChecklistPage({ [LEGACY_KEY]: structuredClone(LEGACY_CHECKLIST) });
  const set = wx.setStorageSync;
  const get = wx.getStorageSync;
  const operations = [];
  wx.getStorageSync = (key) => {
    if (key === PLAN_KEY) operations.push('read plan');
    return get(key);
  };
  wx.setStorageSync = (key, value) => {
    operations.push(key);
    set(key, key === PLAN_KEY ? { ...value, checklist: [] } : value);
  };
  page.onLoad();
  assert.deepEqual(operations, [PLAN_KEY, 'read plan']);
  assert.equal(page._storage[MIGRATED_KEY], undefined);
  assert.deepEqual(page._storage[LEGACY_KEY], LEGACY_CHECKLIST);
  assert.equal(page.data.checklist[0].items[0].checked, true);
  assert.match(page.data.checklistStorageError, /迁移未完成/);
  const partialPlanId = page._storage[PLAN_KEY].planId;

  const restarted = loadChecklistPage(structuredClone(page._storage));
  restarted.onLoad();
  assert.deepEqual(restarted._storage[PLAN_KEY], {
    schemaVersion: 1,
    planId: partialPlanId,
    name: LEGACY_CHECKLIST.eventName,
    date: LEGACY_CHECKLIST.eventDate,
    snapshot: null,
    checklist: LEGACY_CHECKLIST.checklist
  });
  assert.equal(restarted._storage[MIGRATED_KEY], true);
  assert.equal(restarted.data.checklistStorageError, '');
});

test('D19 keeps draft edits when the plan or migration marker cannot be written', () => {
  for (const failingKey of [PLAN_KEY, MIGRATED_KEY]) {
    const page = loadChecklistPage({ [LEGACY_KEY]: structuredClone(LEGACY_CHECKLIST) });
    const set = wx.setStorageSync;
    wx.setStorageSync = (key, value) => {
      if (key === failingKey) throw new Error('simulated storage failure');
      set(key, value);
    };
    page.onLoad();
    page.eventNameChange({ detail: { value: '下次日落试拍' } });
    assert.match(page.data.checklistStorageError, /当前编辑仍在此页/);
    assert.equal(page.data.eventName, '下次日落试拍');
    assert.equal(page._storage[MIGRATED_KEY], undefined);
    assert.deepEqual(page._storage[LEGACY_KEY], LEGACY_CHECKLIST);

    wx.setStorageSync = set;
    page.retryChecklistStorage();
    assert.equal(page._storage[PLAN_KEY].name, '下次日落试拍');
    assert.deepEqual(page._storage[PLAN_KEY].checklist, LEGACY_CHECKLIST.checklist);
    assert.equal(page._storage[MIGRATED_KEY], true);
    assert.equal(page.data.checklistStorageError, '');
    const reopened = loadChecklistPage(structuredClone(page._storage));
    wx.setStorageSync = (key) => assert.fail(`Unexpected write on reopen: ${key}`);
    reopened.onLoad();
    assert.equal(reopened.data.eventName, '下次日落试拍');
    assert.equal(reopened.data.checklistStorageError, '');
  }
});

test('D19 retries a damaged destination and clears the legacy copy when the user deletes the checklist', () => {
  const damagedPlan = { schemaVersion: 1, checklist: 'broken' };
  const page = loadChecklistPage({
    [LEGACY_KEY]: LEGACY_CHECKLIST,
    [PLAN_KEY]: damagedPlan,
    [MIGRATED_KEY]: true
  });
  page.onLoad();
  assert.equal(page.data.checklistReady, false);
  assert.match(page.data.checklistStorageError, /无法读取/);
  assert.deepEqual(page._storage[PLAN_KEY], damagedPlan);

  page._storage[PLAN_KEY] = {
    schemaVersion: 1, planId: 'plan_legacy_checklist', name: LEGACY_CHECKLIST.eventName,
    date: LEGACY_CHECKLIST.eventDate, snapshot: null, checklist: LEGACY_CHECKLIST.checklist
  };
  page.retryChecklistStorage();
  assert.equal(page.data.checklistReady, true);
  assert.equal(page.data.eventName, LEGACY_CHECKLIST.eventName);
  assert.equal(page.data.checklistStorageError, '');
  wx.showModal = ({ success }) => success({ confirm: true });
  page.clearChecklist();
  const reopened = loadChecklistPage(structuredClone(page._storage));
  reopened.onLoad();
  assert.equal(reopened.data.eventName, '');
  assert.equal(reopened.data.eventDate, '');
  assert.equal(reopened.data.checklist[0].items[0].checked, false);
  assert.equal(reopened._storage[LEGACY_KEY], undefined);
  assert.equal(reopened._storage[MIGRATED_KEY], true);
});
