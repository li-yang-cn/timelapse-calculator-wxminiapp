const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const path = require('node:path');

const pagePath = path.resolve(__dirname, '../pages/index/index.js');
const logsPath = path.resolve(__dirname, '../utils/logs/logs.js');

function loadIndexPage() {
  delete require.cache[pagePath];
  delete require.cache[logsPath];

  let pageConfig;
  const storage = {};
  const toastCalls = [];
  const modalCalls = [];
  const actionSheetCalls = [];
  const shareImageCalls = [];

  global.wx = {
    getRealtimeLogManager: () => null,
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
    showModal: (options) => {
      modalCalls.push(options);
    },
    showActionSheet: (options) => {
      actionSheetCalls.push(options);
    },
    showShareImageMenu: (options) => {
      shareImageCalls.push(options);
    },
    setClipboardData: () => {}
  };
  global.Page = (config) => {
    pageConfig = config;
  };

  require(pagePath);

  const page = Object.assign({}, pageConfig, {
    data: JSON.parse(JSON.stringify(pageConfig.data)),
    setData(patch, callback) {
      Object.keys(patch).forEach((key) => {
        const pathParts = key.split('.');
        let target = this.data;
        for (let index = 0; index < pathParts.length - 1; index += 1) {
          const part = pathParts[index];
          target[part] = target[part] || {};
          target = target[part];
        }
        target[pathParts[pathParts.length - 1]] = patch[key];
      });
      if (callback) {
        callback();
      }
    },
    _toastCalls: toastCalls,
    _modalCalls: modalCalls,
    _actionSheetCalls: actionSheetCalls,
    _shareImageCalls: shareImageCalls,
    _storage: storage
  });

  return page;
}

test('resolveCalculation calculates interval and total frames from duration and final duration', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: 10,
    finalDuration: 10,
    frameRate: 25,
    interval: null,
    totalFrames: null
  });

  assert.deepEqual(result, {
    isValid: true,
    values: {
      duration: 10,
      finalDuration: 10,
      frameRate: 25,
      interval: 2.4,
      totalFrames: 250
    }
  });
});

test('resolveCalculation calculates final duration and total frames from duration and interval', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: 10,
    finalDuration: null,
    frameRate: 25,
    interval: 2,
    totalFrames: null
  });

  assert.deepEqual(result, {
    isValid: true,
    values: {
      duration: 10,
      finalDuration: 12,
      frameRate: 25,
      interval: 2,
      totalFrames: 300
    }
  });
});

test('resolveCalculation calculates duration when interval and final duration are provided', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: null,
    finalDuration: 10,
    frameRate: 25,
    interval: 2,
    totalFrames: null
  });

  assert.deepEqual(result, {
    isValid: true,
    values: {
      duration: 8.33,
      finalDuration: 10,
      frameRate: 25,
      interval: 2,
      totalFrames: 250
    }
  });
});

test('resolveCalculation uses provided total frames to calculate final duration', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: 12,
    finalDuration: null,
    frameRate: 24,
    interval: null,
    totalFrames: 144
  });

  assert.deepEqual(result, {
    isValid: true,
    values: {
      duration: 12,
      finalDuration: 6,
      frameRate: 24,
      interval: 5,
      totalFrames: 144
    }
  });
});

test('resolveCalculation rejects total frames that conflict with final duration', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: null,
    finalDuration: 10,
    frameRate: 25,
    interval: null,
    totalFrames: 200
  });

  assert.deepEqual(result, {
    isValid: false,
    code: 'total_frames_final_duration_conflict',
    message: '按成片时长应为250张',
    hasConflict: false
  });
});

test('resolveCalculation accepts a one-frame rounding difference', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: 10,
    finalDuration: null,
    frameRate: 25,
    interval: 2,
    totalFrames: 301
  });

  assert.deepEqual(result, {
    isValid: true,
    values: {
      duration: 10,
      finalDuration: 12.04,
      frameRate: 25,
      interval: 2,
      totalFrames: 301
    }
  });
});

test('resolveCalculation rejects capture frame differences greater than rounding tolerance', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: 10,
    finalDuration: null,
    frameRate: 25,
    interval: 2,
    totalFrames: 302
  });

  assert.deepEqual(result, {
    isValid: false,
    code: 'total_frames_capture_conflict',
    message: '按拍摄参数应为300张',
    hasConflict: true
  });
});

test('resolveCalculation rejects final duration that conflicts with capture settings', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: 10,
    finalDuration: 10,
    frameRate: 25,
    interval: 2,
    totalFrames: null
  });

  assert.deepEqual(result, {
    isValid: false,
    code: 'final_duration_capture_conflict',
    message: '按拍摄参数成片约12秒',
    hasConflict: true
  });
});

test('resolveCalculation rejects missing total frame inputs', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: 10,
    finalDuration: null,
    frameRate: 25,
    interval: null,
    totalFrames: null
  });

  assert.deepEqual(result, {
    isValid: false,
    code: 'insufficient_total_frames',
    message: '参数不足，无法计算总张数'
  });
});

test('resolveCalculation rejects non-positive resolved total frames', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: 10,
    finalDuration: null,
    frameRate: 25,
    interval: null,
    totalFrames: 0
  });

  assert.deepEqual(result, {
    isValid: false,
    code: 'insufficient_total_frames',
    message: '参数不足，无法计算总张数'
  });
});

test('resolveCalculation rejects final duration and total frames without capture duration or interval', () => {
  const page = loadIndexPage();

  const result = page.resolveCalculation({
    duration: null,
    finalDuration: 10,
    frameRate: 25,
    interval: null,
    totalFrames: 250
  });

  assert.deepEqual(result, {
    isValid: false,
    code: 'missing_capture_parameter',
    message: '还需输入拍摄时长或间隔'
  });
});

test('getParsedInputs validates frame rate before calculation', () => {
  const page = loadIndexPage();
  page.data.frameRate = 0;
  page.data.duration = '10';
  page.data.finalDuration = '10';

  assert.deepEqual(page.getParsedInputs(), {
    isValid: false,
    code: 'invalid_frame_rate',
    field: 'frameRate',
    message: '请选择有效帧速率'
  });
});

test('getParsedInputs rejects non-positive numeric fields', () => {
  const page = loadIndexPage();
  page.data.duration = '-1';
  page.data.finalDuration = '10';

  assert.deepEqual(page.getParsedInputs(), {
    isValid: false,
    code: 'invalid_value',
    field: 'duration',
    message: '拍摄时长必须大于0'
  });
});

test('getParsedInputs rejects decimal total frames', () => {
  const page = loadIndexPage();
  page.data.duration = '10';
  page.data.totalFrames = '100.5';

  assert.deepEqual(page.getParsedInputs(), {
    isValid: false,
    code: 'invalid_total_frames',
    field: 'totalFrames',
    message: '总张数必须是整数'
  });
});

test('calculate stores formatted results and marks calculated fields for manual input', () => {
  const page = loadIndexPage();
  page.data.duration = '10';
  page.data.finalDuration = '10';
  page.data.frameRate = 25;

  page.calculate();

  assert.equal(page.data.duration, '10.00');
  assert.equal(page.data.finalDuration, '10.00');
  assert.equal(page.data.interval, '2.40');
  assert.equal(page.data.totalFrames, 250);
  assert.equal(page.data.isCalculated, true);
  assert.deepEqual(page.data.calculatedFields, {
    duration: false,
    finalDuration: false,
    interval: true,
    totalFrames: true
  });
  assert.equal(page.data.history.length, 1);
  assert.deepEqual(page.data.history[0].calculatedFields, page.data.calculatedFields);
});

test('preset calculation emits one consolidated success event', () => {
  const page = loadIndexPage();
  const events = [];
  page.track = (event, payload) => {
    events.push({ event, payload });
  };

  page.applyPreset({
    currentTarget: {
      dataset: {
        index: 2
      }
    }
  });

  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'calculate_success');
  assert.equal(events[0].payload.source, 'preset');
  assert.equal(events[0].payload.sceneKey, 'stars');
  assert.deepEqual(events[0].payload.riskWarningTypes, ['long_duration']);
});

test('D07 compact scene options calculate all six scenes and show the selected reference with the result', () => {
  const app = require('../app.json');
  assert.equal(app.pages[0], 'pages/index/index');
  const template = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8');
  assert.match(template, /wx:for="{{presets}}" wx:key="sceneKey"/);
  assert.match(template, /bindtap="applyPreset" data-index="{{index}}"/);
  assert.match(template, /aria-label="{{item.name}}".*{{item.emoji}}/);
  assert.doesNotMatch(template, /toggleMoreScenes|moreScenesExpanded/);
  assert.ok(template.indexOf('bindtap="applyPreset"') < template.indexOf('id="duration"'));
  for (const field of ['note', 'duration', 'finalDuration', 'frameRate', 'intervalRange']) {
    assert.ok(template.includes('{{selectedPreset.' + field + '}}'));
  }

  const page = loadIndexPage();
  page.onLoad();
  const expected = [
    ['clouds', '云流动', '12.00', 300],
    ['sunset', '日落', '14.40', 375],
    ['stars', '星空', '36.00', 300],
    ['traffic', '车流', '2.40', 250],
    ['crowd', '人群', '3.60', 250],
    ['plants', '植物', '144.00', 300]
  ];
  assert.equal(page.data.presets.length, expected.length);

  expected.forEach(([sceneKey, name, interval, totalFrames], index) => {
    const preset = page.data.presets[index];
    assert.equal(preset.name, name);
    assert.equal(preset.sceneKey, sceneKey);
    assert.ok(preset.note);
    assert.ok(preset.intervalRange);

    page.applyPreset({ currentTarget: { dataset: { index } } });
    assert.equal(page.data.selectedPresetIndex, index);
    assert.equal(page.data.duration, preset.duration.toFixed(2));
    assert.equal(page.data.finalDuration, preset.finalDuration.toFixed(2));
    assert.equal(page.data.frameRate, preset.frameRate);
    assert.equal(page.data.interval, interval);
    assert.equal(page.data.totalFrames, totalFrames);
  });

  assert.equal(page.data.selectedPreset.sceneKey, 'plants');
  assert.equal(page._storage.calculationHistory.length, expected.length);
});

test('Homepage preset taps update and highlight the result in place without scrolling or toasts', () => {
  const page = loadIndexPage();
  const scrolls = [];
  wx.getWindowInfo = () => ({ statusBarHeight: 20, windowHeight: 480 });
  wx.pageScrollTo = options => scrolls.push(options);
  wx.createSelectorQuery = () => {
    const query = {
      in: () => query,
      select: () => query,
      boundingClientRect(callback) {
        callback({ top: 540, bottom: 580 });
        return query;
      },
      exec() {}
    };
    return query;
  };

  for (const [index, emoji] of ['☁️', '🌇', '🌌', '🚗', '🚶', '🌱'].entries()) {
    assert.equal(page.data.presets[index].emoji, emoji);
    page.applyPreset({ currentTarget: { dataset: { index } } });
    assert.equal(page.data.selectedPresetIndex, index);
    assert.equal(page.data.calculatedFields.interval, true);
    assert.equal(page.data.calculatedFields.totalFrames, true);
  }
  assert.deepEqual(scrolls, []);
  assert.deepEqual(page._toastCalls, []);
  assert.deepEqual(page._modalCalls, []);
});

test('D07 card selection clears when the user edits inputs, restores history or resets', () => {
  const page = loadIndexPage();
  const sunset = { currentTarget: { dataset: { index: 1 } } };

  page.applyPreset(sunset);
  page.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '45' } });
  assert.equal(page.data.selectedPresetIndex, null);
  page.calculate();
  assert.equal(page.data.interval, '7.20');
  assert.equal(page.data.selectedPresetIndex, null);

  page.applyPreset(sunset);
  page.loadHistory({ currentTarget: { dataset: { index: 1 } } });
  assert.equal(page.data.interval, '7.20');
  assert.equal(page.data.selectedPresetIndex, null);

  page.applyPreset(sunset);
  page.reset();
  assert.equal(page.data.selectedPresetIndex, null);
});

test('D08 homepage accepts two manual inputs and recalculates from the same inputs', () => {
  const template = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8');
  assert.doesNotMatch(template, /toggleAdvanced|advancedExpanded/);
  for (const id of ['duration', 'finalDuration', 'interval', 'totalFrames']) {
    assert.match(template, new RegExp('id="' + id + '"[^>]+bindinput="inputChange"'));
    assert.ok(template.includes('for="' + id + '"'));
  }
  assert.match(template, /id="frameRate"[^>]*bindchange="pickerChange"/);
  assert.match(template, /bindtap="calculate"/);

  const page = loadIndexPage();
  page.onLoad();
  assert.equal(page.data.frameRate, 25);

  page.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '1' } });
  page.inputChange({ currentTarget: { id: 'finalDuration' }, detail: { value: '13' } });
  page.calculate();
  assert.equal(page.data.interval, '0.18');
  assert.equal(page.data.totalFrames, 325);
  assert.equal(page._storage.calculationHistory.length, 1);

  page.calculate();
  assert.equal(page._modalCalls.length, 0);
  assert.equal(page.data.isCalculated, true);
  assert.equal(page._storage.calculationHistory.length, 2);

  page.inputChange({ currentTarget: { id: 'finalDuration' }, detail: { value: '600' } });
  assert.equal(page.data.lastResult, null);
  page.calculate();
  assert.equal(page.data.lastResult, null);
  assert.match(page._toastCalls.at(-1).title, /拍摄间隔太短/);
  assert.match(page.data.inputHint, /拍摄间隔太短/);
  assert.equal(page._storage.calculationHistory.length, 2);
});

test('D08 all five inputs stay visible and both current and legacy history can be restored', () => {
  const page = loadIndexPage();
  page._storage.calculationHistory = [
    { duration: 30, finalDuration: 10, frameRate: 25, interval: 7.2, totalFrames: 250 }
  ];
  page.onLoad();
  page.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '10' } });
  page.pickerChange({ detail: { value: '0' } });
  page.inputChange({ currentTarget: { id: 'interval' }, detail: { value: '2.5' } });
  page.calculate();
  assert.equal(page.data.frameRate, 24);
  assert.equal(page.data.finalDuration, '10.00');
  assert.equal(page.data.interval, '2.50');
  assert.equal(page.data.totalFrames, 240);
  assert.equal(page.data.calculatedFields.interval, false);

  page.reset();
  assert.equal(page.data.frameRate, 25);
  assert.equal(page.data.lastResult, null);
  page.toggleHistory();
  assert.equal(page.data.historyExpanded, true);
  page.loadHistory({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(page.data.frameRateIndex, 0);
  assert.equal(page.data.totalFrames, 240);
  page.inputChange({ currentTarget: { id: 'interval' }, detail: { value: '2' } });
  page.calculate();
  assert.equal(page.data.finalDuration, '12.50');
  assert.equal(page.data.totalFrames, 300);

  page.loadHistory({ currentTarget: { dataset: { index: 2 } } });
  assert.equal(page.data.duration, '30.00');
  assert.equal(page.data.interval, '7.20');
  assert.equal(page.data.totalFrames, 250);
});

test('D11 previews changed values and recalculates from each selected basis', () => {
  for (const [basis, changes, interval, frames] of [
    [['duration', 'interval'], ['成片时长：10秒 → 12秒', '总张数：未填 → 300张'], '2.00', 300],
    [['duration', 'finalDuration'], ['拍摄间隔：2秒 → 2.4秒', '总张数：未填 → 250张'], '2.40', 250]
  ]) {
    const page = loadIndexPage();
    const events = [];
    page.track = (event, payload) => events.push({ event, payload });
    for (const [id, value] of Object.entries({ duration: '10', finalDuration: '10', interval: '2' })) {
      page.inputChange({ currentTarget: { id }, detail: { value } });
    }
    page.calculate();
    assert.equal(page.data.history.length, 0);
    const index = page.data.conflict.choices.findIndex(choice => choice.basisFields.join() === basis.join());
    assert.deepEqual(page.data.conflict.choices[index].changes, changes);
    page.chooseConflictBasis({ currentTarget: { dataset: { index } } });
    assert.equal(page.data.conflict, null);
    assert.equal(page.data.interval, interval);
    assert.equal(page.data.totalFrames, frames);
    assert.deepEqual(page.getCurrentProvidedFields().sort(), [...basis].sort());
    assert.equal(page.data.history.length, 1);
    assert.deepEqual(events.map(item => item.event), [
      'calculate_conflict_prompt', 'calculate_conflict_resolution', 'calculate_success', 'plan_effective_use'
    ]);
    assert.deepEqual(events[1].payload.basisFields, basis);
    assert.ok(events.every(item => item.payload.planId === page.data.lastResult.planId));
  }
});

test('D10 keeps results in the editable rows and plan actions under more', () => {
  const template = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8');
  const menu = template.slice(template.indexOf('<view wx:if="{{detailsOpen}}">'));
  assert.match(menu, /class="action-sheet"[^>]*aria-label="更多操作"/);
  assert.doesNotMatch(template, /class="result-summary"/);
  for (const field of ['duration', 'finalDuration', 'interval', 'totalFrames']) {
    assert.match(template, new RegExp('id="' + field + '"[^>]*value="{{' + field + '}}"[^>]*bindinput="inputChange"'));
    assert.ok(template.includes('wx:if="{{calculatedFields.' + field + '}}" class="derived-mark"'));
  }
  assert.match(menu, /wx:if="{{lastResult && lastResult.interval % 1 !== 0}}"[^>]*>若设备不支持该小数间隔/);
  assert.match(menu, /bindtap="usePlan">使用方案/);
  assert.match(menu, /bindtap="toggleDetails">关闭/);
  assert.match(template, /bindtap="copyResult">复制/);
});

test('D11 cancellation preserves conflicting inputs and history', () => {
  const page = loadIndexPage();
  const events = [];
  page.track = (event, payload) => {
    events.push({ event, payload });
  };
  page.data.duration = '10';
  page.data.finalDuration = '10';
  page.data.interval = '2';

  page.calculate();
  page.cancelConflict();
  assert.equal(page.data.conflict, null);
  assert.equal(page.data.history.length, 0);

  assert.equal(page.data.duration, '10');
  assert.equal(page.data.finalDuration, '10');
  assert.equal(page.data.interval, '2');
  assert.deepEqual(events.map((item) => item.event), [
    'calculate_conflict_prompt',
    'calculate_conflict_resolution'
  ]);
  assert.equal(events[1].payload.action, 'reject');
});

test('share poster model contains calculation values and risk reminder', () => {
  const page = loadIndexPage();

  const poster = page.getSharePosterModel({
    duration: 180,
    finalDuration: 12,
    frameRate: 25,
    interval: 36,
    totalFrames: 300
  });

  assert.equal(poster.title, '延时摄影拍摄方案');
  assert.deepEqual(poster.rows.map((row) => row.value), [
    '180 分钟',
    '12 秒',
    '25 fps',
    '36 秒',
    '300 张'
  ]);
  assert.match(poster.reminder, /拍摄时长较长/);
});

test('generated share image offers share save and preview actions', async () => {
  const page = loadIndexPage();
  const events = [];
  page.data.lastResult = {
    duration: 60,
    finalDuration: 12,
    frameRate: 25,
    interval: 12,
    totalFrames: 300
  };
  page.generateShareImage = () => Promise.resolve('/tmp/share-poster.png');
  page.track = (event, payload) => {
    events.push({ event, payload });
  };

  const filePath = await page.openShareImageActions();

  assert.equal(filePath, '/tmp/share-poster.png');
  assert.equal(page.data.shareImageGenerating, false);
  assert.deepEqual(page._actionSheetCalls[0].itemList, [
    '分享给好友',
    '保存到相册',
    '预览图片'
  ]);
  assert.equal(events[0].event, 'share_image_generated');

  page._actionSheetCalls[0].success({ tapIndex: 0 });
  assert.equal(page._shareImageCalls[0].path, '/tmp/share-poster.png');
});

test('D09 calculator shows the missing fields for each partial combination', () => {
  const template = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8');
  assert.match(template, /wx:if="{{inputHint}}"[^>]*>{{inputHint}}/);
  assert.match(template, /bindtap="calculate"/);
  const page = loadIndexPage();
  const events = [];
  page.track = (event, payload) => events.push({ event, payload });
  const input = (id, value) => page.inputChange({ currentTarget: { id }, detail: { value } });

  for (const [fields, hint] of [
    [{}, /拍摄时长和成片时长/],
    [{ duration: '  ' }, /拍摄时长和成片时长/],
    [{ duration: '10' }, /成片时长或拍摄间隔或总张数/],
    [{ finalDuration: '10' }, /拍摄时长或拍摄间隔/],
    [{ interval: '2.4' }, /拍摄时长或成片时长或总张数/],
    [{ totalFrames: '250' }, /拍摄时长或拍摄间隔/],
    [{ finalDuration: '10', totalFrames: '250' }, /拍摄时长或拍摄间隔/],
    [{ finalDuration: '10', totalFrames: '200' }, /拍摄时长或拍摄间隔/]
  ]) {
    page.reset();
    for (const [field, value] of Object.entries(fields)) input(field, value);
    if (Object.keys(fields).length) assert.match(page.data.inputHint, hint);
    page.calculate();
    assert.match(page.data.inputHint, hint);

    const providedFields = Object.keys(fields).filter((field) => fields[field].trim());
    assert.deepEqual(events.pop(), {
      event: 'input_validation_failed',
      payload: {
        source: 'manual',
        reason: providedFields.length === 2 ? 'missing_capture_parameter' : 'insufficient_parameters',
        providedFields,
        field: undefined
      }
    });
    assert.equal(page.data.lastResult, null);
  }
  assert.equal(page._modalCalls.length, 0);
  assert.equal(page.data.history.length, 0);
});

test('D09 every independent pair calculates from the homepage', () => {
  const page = loadIndexPage();
  const values = { duration: '10', finalDuration: '10', interval: '2.4', totalFrames: '250' };
  for (const pair of [
    ['duration', 'finalDuration'], ['duration', 'interval'], ['duration', 'totalFrames'],
    ['finalDuration', 'interval'], ['interval', 'totalFrames']
  ]) {
    page.reset();
    for (const id of pair) {
      page.inputChange({ currentTarget: { id }, detail: { value: values[id] } });
    }
    assert.equal(page.data.inputHint, '');
    page.calculate();
    assert.equal(page.data.lastResult.duration, 10);
    assert.equal(page.data.lastResult.finalDuration, 10);
    assert.equal(page.data.lastResult.interval, 2.4);
    assert.equal(page.data.lastResult.totalFrames, 250);
    assert.equal(page.data.inputHint, '');
  }
  assert.equal(page.data.history.length, 5);
});

test('D09 invalid input identifies the field and can be corrected in place', () => {
  const page = loadIndexPage();
  const input = (id, value) => page.inputChange({ currentTarget: { id }, detail: { value } });
  input('duration', '10');
  input('finalDuration', '10');
  for (const [value, hint] of [
    ['0', /拍摄时长必须大于0/],
    ['-1', /拍摄时长必须大于0/],
    ['10x', /请输入有效的拍摄时长数值/]
  ]) {
    input('duration', value);
    page.calculate();
    assert.match(page.data.inputHint, hint);
    assert.equal(page.data.duration, value);
    assert.equal(page.data.lastResult, null);
  }
  input('duration', '10');
  input('totalFrames', '0.5');
  page.calculate();
  assert.match(page.data.inputHint, /总张数必须是整数/);
  assert.equal(page.data.history.length, 0);

  input('totalFrames', '');
  assert.equal(page.data.inputHint, '');
  page.calculate();
  assert.equal(page.data.lastResult.interval, 2.4);
  assert.equal(page.data.lastResult.totalFrames, 250);
  assert.equal(page.data.history.length, 1);

  input('duration', '');
  assert.match(page.data.inputHint, /拍摄时长或拍摄间隔/);
  assert.equal(page.data.lastResult, null);
  page.reset();
  assert.equal(page.data.inputHint, '');
  page.loadHistory({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(page.data.inputHint, '');
});

test('D11 risk display requires exposure and acknowledgement applies once to the displayed plan', () => {
  const page = loadIndexPage();
  const events = [];
  const observers = [];
  page.track = (event, payload) => events.push({ event, payload });
  page.createIntersectionObserver = () => {
    const observer = {
      relativeToViewport() { return this; },
      observe(selector, callback) {
        assert.equal(selector, '.risk-panel');
        this.notify = ratio => callback({ intersectionRatio: ratio });
      },
      disconnect() { this.disconnected = true; }
    };
    observers.push(observer);
    return observer;
  };
  page.applyPreset({ currentTarget: { dataset: { index: 2 } } });
  const { planId } = page.data.lastResult;
  observers[0].notify(0);
  page.onHide();
  observers[0].notify(1);
  assert.equal(events.some(item => item.event === 'risk_warning_display'), false);
  page.onShow();
  observers[1].notify(0.25);
  observers[1].notify(1);
  page.acknowledgeRisks();
  page.acknowledgeRisks();
  const risks = events.filter(item => item.event.startsWith('risk_warning_'));
  assert.deepEqual(risks.map(item => item.event), ['risk_warning_display', 'risk_warning_handle']);
  assert.ok(risks.every(item => item.payload.planId === planId));
  assert.deepEqual(risks[0].payload.riskWarningTypes, ['long_duration']);
  assert.equal(page.data.riskAcknowledged, true);
  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  assert.deepEqual(page.data.riskWarnings, []);
  page.loadHistory({ currentTarget: { dataset: { index: 1 } } });
  assert.equal(page.data.riskAcknowledged, false);
  observers[2].notify(1);
  assert.equal(events.at(-1).event, 'risk_warning_display');
  assert.equal(events.at(-1).payload.planId, planId);
});

test('D11 page exposes previews, basis selection, cancellation and risk acknowledgement', () => {
  const template = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8');
  for (const binding of ['chooseConflictBasis', 'cancelConflict', 'acknowledgeRisks']) {
    assert.ok(template.includes('bindtap="' + binding + '"'));
  }
  assert.match(template, /wx:for="{{item.changes}}"/);
});

function openShareSelfTest() {
  const page = loadIndexPage();
  wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'develop' } });
  page.onLoad();
  return page;
}

test('D12 developer panel round-trips each independent basis using unrounded inputs', () => {
  const { parseSharePath } = require('../utils/share-plan');
  for (const inputs of [
    { duration: 10, finalDuration: 10.0199 },
    { duration: 10, interval: 2.499 },
    { duration: 10, totalFrames: 251 },
    { interval: 2.499, finalDuration: 10.0199 },
    { interval: 2.499, totalFrames: 251 }
  ]) {
    const page = openShareSelfTest();
    page.setData(inputs);
    page.calculate();
    const original = page.data.lastResult;
    page.exportSelfTestPath();
    const parsed = parseSharePath(page.data.selfTestPath);
    assert.deepEqual([...parsed.providedFields].sort(), Object.keys(inputs).sort());
    for (const field of Object.keys(inputs)) assert.equal(parsed.inputs[field], inputs[field]);
    page.reset();
    page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
    const events = [];
    page.track = (name) => events.push(name);
    page.importSelfTestPath();
    const imported = page.data.lastResult;
    assert.notEqual(imported.planId, original.planId);
    assert.deepEqual({ ...imported, planId: original.planId }, original);
    assert.equal(page.data.selectedPreset, null);
    assert.deepEqual(events, ['calculate_success']);
  }
});

test('D12 all scene snapshots restore and export only permitted parameters', () => {
  const page = openShareSelfTest();
  for (const [index, preset] of page.data.presets.entries()) {
    page.applyPreset({ currentTarget: { dataset: { index } } });
    page.exportSelfTestPath();
    const firstPath = page.data.selfTestPath;
    assert.match(firstPath, /^\/pages\/index\/index\?v=1&sceneKey=[a-z]+&shareBatch=share_[a-z0-9_]+&fps=25&duration=\d+&finalDuration=\d+$/);
    page.exportSelfTestPath();
    assert.notEqual(firstPath, page.data.selfTestPath);
    page.reset();
    page.importSelfTestPath();
    assert.equal(page.data.selectedPresetIndex, index);
    assert.equal(page.data.lastResult.sceneKey, preset.sceneKey);
    assert.equal(page.data.lastResult.totalFrames, preset.finalDuration * preset.frameRate);
  }
});

test('D12 invalid imports preserve manual inputs and history, and allow recovery', () => {
  const page = openShareSelfTest();
  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  page.exportSelfTestPath();
  const path = page.data.selfTestPath;
  const boundaryPath = (path + '.').padEnd(512, '0');
  const { parseSharePath } = require('../utils/share-plan');
  assert.equal(parseSharePath(boundaryPath).inputs.finalDuration, 15);
  assert.equal(parseSharePath(boundaryPath + '0'), null);
  page.reset();
  page.setData({ duration: '10' });
  for (const invalid of [
    '', path.replace('v=1', 'v=2'), path.replace('pages/index', 'pages/other'),
    path.replace('sunset', 'unknown'), path.replace('share_', 'other_'),
    path + '&fps=30', path + '&note=text', path.replace('duration=90', 'totalFrames=375'),
    path.replace('duration=90', 'interval=0'), path.replace('duration=90', 'interval=-1'),
    path.replace('fps=25', 'fps=23'), path.replace('duration=90', 'duration=1e300'),
    path.replace('finalDuration=15', 'totalFrames=1.5'), path.replace('duration=90', 'duration=0.00001'),
    path.replace('duration=90', 'duration=90%20'), path + '0'.repeat(512)
  ]) {
    page.editSelfTestPath({ detail: { value: invalid } });
    page.importSelfTestPath();
    assert.equal(page.data.lastResult, null);
    assert.equal(page.data.duration, '10');
    assert.equal(page.data.history.length, 1);
    assert.match(page._toastCalls.at(-1).title, /路径无效/);
  }
  page.setData({ finalDuration: '10' });
  page.calculate();
  assert.equal(page.data.lastResult.interval, 2.4);
});

test('D12 panel is bound on the calculator and restricted to development', () => {
  const template = fs.readFileSync(path.join(path.dirname(pagePath), 'index.wxml'), 'utf8');
  for (const binding of ['wx:if="{{developerTools}}"', 'bindtap="exportSelfTestPath"',
    'bindinput="editSelfTestPath"', 'bindtap="importSelfTestPath"']) assert.ok(template.includes(binding));
  for (const envVersion of ['develop', 'trial', 'release', 'unknown']) {
    const page = loadIndexPage();
    wx.getAccountInfoSync = () => ({ miniProgram: { envVersion } });
    page.onLoad();
    assert.equal(page.data.developerTools, envVersion === 'develop');
  }
});

test('D13 native friend card restores an edited sunset on an independent calculator', () => {
  const template = fs.readFileSync(path.join(path.dirname(pagePath), 'index.wxml'), 'utf8');
  assert.match(template, /<button class="quick-share" open-type="share">分享给好友<\/button>/);
  const sender = loadIndexPage();
  sender.onLoad();
  sender.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  sender.inputChange({ currentTarget: { id: 'duration' }, detail: { value: '45' } });
  sender.calculate();
  const sent = [];
  sender.track = (event, payload) => sent.push({ event, payload });
  const card = sender.onShareAppMessage({ from: 'button' });
  const url = new URL(card.path, 'https://example.invalid');
  assert.equal(url.pathname, '/pages/index/index');
  assert.equal(sent[0].event, 'share_intent');
  assert.equal(sent[0].payload.shareBatch, url.searchParams.get('shareBatch'));
  assert.notEqual(sender.onShareAppMessage({ from: 'menu' }).path, card.path);

  const receiver = loadIndexPage();
  const received = [];
  receiver.track = (event, payload) => received.push({ event, payload });
  receiver.onLoad(Object.fromEntries(url.searchParams));
  receiver.onShow();
  assert.equal(receiver.data.developerTools, false);
  assert.equal(receiver.data.selectedPreset.sceneKey, 'sunset');
  const result = receiver.data.lastResult;
  assert.notEqual(result.planId, sender.data.lastResult.planId);
  assert.deepEqual({ ...result, planId: sender.data.lastResult.planId }, sender.data.lastResult);
  assert.equal(result.interval, 7.2);
  assert.equal(result.totalFrames, 375);
  assert.equal(receiver.data.history.length, 1);
  assert.deepEqual(received.map(e => e.event), ['calculate_success', 'shared_plan_open', 'page_view']);
  assert.equal(received[0].payload.source, 'share');
  assert.equal(received[1].payload.shareBatch, sent[0].payload.shareBatch);
  assert.equal(received[1].payload.planId, result.planId);
  receiver.usePlan();
  assert.equal(received.at(-1).event, 'plan_effective_use');
  assert.equal(received.at(-1).payload.planId, result.planId);
});

test('D13 ordinary entries and damaged native cards leave a usable calculator', () => {
  const sender = loadIndexPage();
  assert.equal(sender.onShareAppMessage().path, '/pages/index/index');
  sender.applyPreset({ currentTarget: { dataset: { index: 0 } } });
  const query = Object.fromEntries(new URLSearchParams(sender.onShareAppMessage().path.split('?')[1]));
  for (const changes of [{ v: '2' }, { duration: '0' }, { duration: '0.000001' },
    { finalDuration: '1'.repeat(513) }, { duration: 12 }, { duration: '5&fps=30' }, { extra: 'x' }]) {
    const receiver = loadIndexPage();
    receiver.onLoad({ ...query, ...changes });
    assert.match(receiver._toastCalls.at(-1).title, /路径无效/);
    assert.equal(receiver.data.history.length, 0);
    assert.equal(receiver.data.lastResult, null);
    receiver.setData({ duration: '10', finalDuration: '10' });
    receiver.calculate();
    assert.equal(receiver.data.lastResult.interval, 2.4);
  }
  const ordinary = loadIndexPage();
  ordinary.onLoad({ channel: 'tutorial', campaign: 'sunset' });
  assert.equal(ordinary._toastCalls.length, 0);
  assert.equal(ordinary.data.lastResult, null);
});

test('D15 sunset poster retries after generation failure and exports the entire canvas', async () => {
  const template = fs.readFileSync(path.join(path.dirname(pagePath), 'index.wxml'), 'utf8');
  assert.match(template, /bindtap="openShareImageActions"/);
  const page = loadIndexPage();
  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  const result = page.data.lastResult;

  await page.openShareImageActions(); // Canvas unavailable on the first attempt.
  assert.equal(page._toastCalls.at(-1).title, '海报生成失败，请重试');
  assert.equal(page.data.lastResult, result);
  assert.equal(page.data.shareImageGenerating, false);
  assert.equal(page._actionSheetCalls.length, 0);

  const labels = [];
  const context = {
    scale() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
    quadraticCurveTo() {}, closePath() {}, fill() {}, stroke() {},
    fillText(label) { labels.push(label); },
    drawImage(image) { assert.equal(image.src, '/images/qr_code.jpg'); }
  };
  const canvas = {
    getContext: () => context,
    createImage() {
      return {
        get src() { return this.source; },
        set src(value) { this.source = value; this.onload(); }
      };
    }
  };
  page.getShareCanvasNode = async () => ({ node: canvas });
  wx.canvasToTempFilePath = options => {
    assert.equal(options.canvas, canvas);
    assert.deepEqual([options.width, options.height], [750, 1000]);
    options.success({ tempFilePath: 'sunset.png' });
  };
  assert.equal(await page.openShareImageActions(), 'sunset.png');
  for (const label of ['拍摄场景：日落', '90 分钟', '15 秒', '25 fps', '14.4 秒', '375 张',
    '通用码 · 扫码打开计算器']) assert.ok(labels.includes(label), label);
  assert.equal(page._actionSheetCalls.length, 1);
  assert.equal(page.getSharePosterModel({ ...result, sceneKey: undefined }).scene, '手动方案');
});

test('D15 poster menu handles unavailable APIs, failed actions, denied permission and cancellation', async () => {
  const page = loadIndexPage();
  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  const filePath = 'sunset.png';
  page.generateShareImage = async () => filePath;
  await page.openShareImageActions();
  const choose = tapIndex => page._actionSheetCalls[0].success({ tapIndex });
  const previews = [];
  wx.previewImage = options => previews.push(options.current);
  delete wx.showShareImageMenu;
  choose(0);
  assert.equal(page._toastCalls.at(-1).title, '请长按图片分享');
  choose(1);
  assert.equal(page._toastCalls.at(-1).title, '请长按图片保存');

  wx.showShareImageMenu = options => options.fail({ errMsg: 'share:fail' });
  wx.saveImageToPhotosAlbum = options => options.fail({ errMsg: 'save:fail' });
  choose(0);
  choose(1);
  assert.deepEqual(previews, Array(4).fill(filePath));
  wx.saveImageToPhotosAlbum = options => options.fail({ errMsg: 'auth deny' });
  choose(1);
  assert.equal(page._modalCalls[0].title, '需要相册权限');
  const toastCount = page._toastCalls.length;
  wx.showShareImageMenu = wx.saveImageToPhotosAlbum = options => options.fail({ errMsg: 'cancel' });
  choose(0);
  choose(1);
  assert.equal(previews.length, 4);
  assert.equal(page._toastCalls.length, toastCount);
  assert.equal(page._modalCalls.length, 1);
});


test('Homepage keeps all common controls ahead of the on-demand history and plans', () => {
  const template = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8');
  const core = template.slice(0, template.indexOf('wx:if="{{inputHint}}"'));
  assert.match(core, /aria-label="{{item.name}}" aria-pressed="{{selectedPresetIndex === index}}"/);
  for (const field of ['duration', 'finalDuration', 'frameRate', 'interval', 'totalFrames']) {
    assert.ok(core.includes('id="' + field + '"'));
  }
  assert.match(core, /bindtap="calculate">计算/);
  assert.match(core, /disabled="{{!lastResult}}" bindtap="copyResult">复制/);
  assert.match(core, /<button bindtap="reset">重置/);
  assert.match(core, /bindtap="toggleHistory" aria-expanded="{{historyExpanded}}">历史/);
  assert.match(core, /aria-label="更多操作"[^>]*bindtap="toggleDetails">•••/);
  assert.match(template, /class="history" wx:if="{{historyExpanded}}"/);
  assert.match(template, /wx:if="{{plansOpen && \(recentPlansUnavailable \|\| recentPlans.length\)}}" class="recent-plans"/);
  assert.doesNotMatch(core, /open-type="share"|保存|方案|计划|参考/);
});

test('Homepage keeps three saved plans folded and closes history and menus when a result is loaded', () => {
  const page = loadIndexPage();
  page.onLoad();
  assert.equal(page.data.inputHint, '');
  for (const index of [0, 1, 2]) {
    page.applyPreset({ currentTarget: { dataset: { index } } });
    page.toggleDetails();
    page.openPlanName();
    page.editPlanName({ detail: { value: '测试计划' + index } });
    page.saveCurrentPlan();
  }
  assert.equal(page.data.recentPlans.length, 3);
  page.reset();
  assert.equal(page.data.plansOpen, false);
  assert.equal(page.data.historyExpanded, false);
  assert.equal(page.data.detailsOpen, false);

  page.toggleDetails();
  page.togglePlans();
  assert.equal(page.data.plansOpen, true);
  assert.equal(page.data.detailsOpen, false);
  page.toggleHistory();
  assert.equal(page.data.plansOpen, false);
  assert.equal(page.data.historyExpanded, true);
  page.loadHistory({ currentTarget: { dataset: { index: 1 } } });
  assert.equal(page.data.historyExpanded, false);
  assert.equal(page.data.interval, '14.40');
  assert.equal(page.data.recentPlans.length, 3);
});

test('Homepage menu opens and closes with and without a result', () => {
  const page = loadIndexPage();
  page.onLoad();
  page.toggleDetails();
  assert.equal(page.data.detailsOpen, true);
  page.toggleDetails();
  assert.equal(page.data.detailsOpen, false);
  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  page.toggleDetails();
  page.openPlanName();
  page.toggleDetails();
  assert.equal(page.data.planNameDraft, null);
  assert.equal(page.data.detailsOpen, false);
  page.toggleDetails();
  page.usePlan();
  assert.equal(page.data.detailsOpen, false);
  assert.equal(page.data.interval, '14.40');
  assert.deepEqual(page._toastCalls, []);
});

test('Homepage menu can close during poster generation without opening another menu', async () => {
  const page = loadIndexPage();
  page.applyPreset({ currentTarget: { dataset: { index: 1 } } });
  page.toggleDetails();
  let finishPoster;
  page.generateShareImage = () => new Promise(resolve => { finishPoster = resolve; });
  const generating = page.openShareImageActions();
  assert.equal(page.data.shareImageGenerating, true);
  page.toggleDetails();
  finishPoster('/tmp/test-poster.png');
  await generating;
  assert.equal(page.data.detailsOpen, false);
  assert.equal(page.data.shareImageGenerating, false);
  assert.deepEqual(page._actionSheetCalls, []);
});
