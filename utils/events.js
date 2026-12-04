const log = require('./logs/logs');
const { APP_VERSION } = require('./util');
const { createRuntimeId, isRuntimeId, PAGE_PATHS } = require('./entry');
const { normalizeSource } = require('./attribution');

const EVENT_VERSION = 1;
const EVENT_PREFIX = '[EVENT] ';
// 本仓库的单条日志预算，包含前缀。
const MAX_EVENT_BYTES = 768;
const PAGES = ['index', 'checklist', 'instructions'];
const ENVIRONMENTS = ['develop', 'trial', 'release'];
const SCENE_KEYS = ['clouds', 'sunset', 'stars', 'traffic', 'crowd', 'plants'];
const CALCULATION_FIELDS = ['duration', 'finalDuration', 'interval', 'totalFrames'];
const RISK_TYPES = ['high_total_frames', 'short_interval', 'long_duration'];

const oneOf = (...values) => (value) => values.includes(value) ? value : undefined;
const enumList = (values) => (value) => Array.isArray(value) ?
    values.filter((item) => value.includes(item)) : undefined;
const integerIn = (min, max) => (value) =>
    Number.isInteger(value) && value >= min && value <= max ? value : undefined;
const boolean = (value) => typeof value === 'boolean' ? value : undefined;
const platformScene = integerIn(1000, 9999);
const sceneKey = oneOf(...SCENE_KEYS);
const plan = {
    planId: (value) => isRuntimeId(value, 'plan') ? value : undefined,
    sceneKey
};

const sharedPlan = { ...plan, shareBatch: value => isRuntimeId(value, 'share') ? value : undefined };

const calculation = {
    source: oneOf('manual', 'preset'),
    sceneKey,
    presetIndex: integerIn(0, SCENE_KEYS.length - 1),
    providedFields: enumList(CALCULATION_FIELDS)
};
const failure = {
    ...calculation,
    reason: oneOf(
        'validation_failed', 'invalid_frame_rate', 'invalid_value', 'invalid_total_frames',
        'insufficient_parameters', 'insufficient_total_frames', 'missing_capture_parameter',
        'total_frames_final_duration_conflict', 'total_frames_capture_conflict', 'final_duration_capture_conflict',
        'invalid_interval_result', 'zero_frame_result', 'result_out_of_range'
    )
};
const conflict = { ...failure, planId: plan.planId, basisFields: enumList(CALCULATION_FIELDS) };
const historyCount = { historyCount: integerIn(0, Number.MAX_SAFE_INTEGER) };
const riskFlag = { hasRiskWarnings: boolean };
const SCHEMAS = new Map(Object.entries({
    entry_open: {
        reason: oneOf('cold_start', 'external_entry', 'background_timeout'),
        path: (value) => value === null || PAGE_PATHS.has(value) ? value : undefined,
        platformScene: (value) => value === null ? null : platformScene(value),
        currentSource: normalizeSource,
        firstSource: normalizeSource
    },
    page_view: {},
    calculate_success: {
        ...calculation,
        source: oneOf('manual', 'preset', 'self_test', 'share'),
        planId: plan.planId,
        calculatedFields: enumList(CALCULATION_FIELDS),
        riskWarningCount: integerIn(0, RISK_TYPES.length),
        riskWarningTypes: enumList(RISK_TYPES)
    },
    input_validation_failed: {
        ...calculation,
        reason: oneOf('invalid_frame_rate', 'invalid_value', 'invalid_total_frames',
            'insufficient_parameters', 'missing_capture_parameter'),
        field: oneOf(...CALCULATION_FIELDS, 'frameRate')
    },
    calculate_failed: failure,
    calculate_conflict_prompt: conflict,
    calculate_conflict_resolution: { ...conflict, action: oneOf('accept', 'reject') },
    risk_warning_display: { ...plan, riskWarningTypes: enumList(RISK_TYPES) },
    risk_warning_handle: { ...plan, riskWarningTypes: enumList(RISK_TYPES), action: oneOf('acknowledge') },
    history_clear: historyCount,
    history_expand: historyCount,
    history_collapse: historyCount,
    history_load: { index: integerIn(0, Number.MAX_SAFE_INTEGER), ...plan },
    copy_result: { source: oneOf('history', 'current'), ...riskFlag, ...plan },
    plan_effective_use: { ...plan, action: oneOf('calculate', 'use_plan', 'copy_result') },
    share_intent: sharedPlan,
    shared_plan_open: sharedPlan,
    share_image_generated: riskFlag,
    share_image_failed: { stage: oneOf('generate') },
    share_image_action: { action: oneOf('share', 'save', 'preview'), result: oneOf('success', 'failed') }
}));

function getEnvironment() {
    try {
        const { miniProgram } = wx.getAccountInfoSync();
        if (miniProgram && ENVIRONMENTS.includes(miniProgram.envVersion)) return miniProgram.envVersion;
    } catch {
        // 旧基础库可能没有账号信息接口。
    }
    return 'unknown';
}

function trackEvent(event, page, context, payload = {}, pageInstanceId) {
    const schema = SCHEMAS.get(event);
    const isEntry = event === 'entry_open';
    if (!schema || (isEntry ? page !== 'app' : !PAGES.includes(page)) || !context || !context.entry) return;
    const { sessionId, entry: { entryId } } = context;
    if (!isRuntimeId(sessionId, 's') || !isRuntimeId(entryId, 'e')) return;
    if (!isEntry && !isRuntimeId(pageInstanceId, 'p')) return;

    const safePayload = {};
    for (const [field, validate] of Object.entries(schema)) {
        const value = validate(payload[field]);
        if (value !== undefined) safePayload[field] = value;
    }
    if (event === 'plan_effective_use' && (!safePayload.planId || !safePayload.action)) return;
    // 保留旧版入口事件的 payload.entryId，便于旧报表继续读取。
    if (isEntry) safePayload.entryId = entryId;
    const message = EVENT_PREFIX + JSON.stringify({
        eventVersion: EVENT_VERSION,
        eventId: createRuntimeId('evt'),
        event,
        ts: Date.now(),
        page,
        appVersion: APP_VERSION,
        environment: getEnvironment(),
        sessionId,
        entryId,
        pageInstanceId: isEntry ? undefined : pageInstanceId,
        payload: safePayload
    });
    // 事件契约仅使用 ASCII，字符数即 UTF-8 字节数。
    if (message.length > MAX_EVENT_BYTES || /[^\x20-\x7e]/.test(message)) return;
    try {
        log.info(message);
    } catch {
        // 日志不可用时继续计算和页面操作。
    }
}

function trackPage(page, name, event = 'page_view', payload) {
    const app = typeof getApp === 'function' ? getApp() : null;
    if (!app) return;
    if (!page.pageInstanceId) page.pageInstanceId = createRuntimeId('p');
    trackEvent(event, name, app.globalData, payload, page.pageInstanceId);
}

module.exports = { getEnvironment, trackEvent, trackPage, MAX_EVENT_BYTES };
