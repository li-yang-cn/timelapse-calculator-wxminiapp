const { createRuntimeId, isRuntimeId } = require('./entry');
const { FRAME_RATES } = require('./share-plan');
const { SCENE_KEYS } = require('./util');

const STORAGE_KEY = 'savedShootingPlan';
const PLAN_NAME_LIMIT = 40;
const CHECKLIST_ITEM_LIMIT = 100;
const SCHEMA_VERSION = 2;
const LEGACY_PLAN_ID = 'local_legacy_plan_1';
const FIELDS = ['duration', 'finalDuration', 'interval', 'totalFrames'];
const DEVICE_TEMPLATES = new Map([
    ['phone', [
        '手机已充电，移动电源和充电线已准备',
        '手机夹和三脚架已锁紧',
        '已清洁摄像头并确认剩余存储空间',
        '已关闭干扰通知并试拍，确认间隔拍摄可用'
    ]],
    ['camera', [
        '相机电池已充电，备用电池已准备',
        '镜头和滤镜已清洁，三脚架已锁紧',
        '存储卡空间足够，备用卡已准备',
        '已测试机内间隔拍摄或外接快门线'
    ]]
]);

function newChecklistItem(text) {
    return { id: createRuntimeId('item'), text, checked: false };
}

function normalizeDeviceChecklist(checklist) {
    if (!DEVICE_TEMPLATES.has(checklist?.device) || !Array.isArray(checklist.items)) {
        throw new Error('Invalid device checklist');
    }
    const ids = new Set();
    const items = checklist.items.map(item => {
        const { id, text, checked } = item || {};
        if (!isRuntimeId(id, 'item') || ids.has(id) || typeof text !== 'string' ||
            !text.trim() || text.length > CHECKLIST_ITEM_LIMIT || typeof checked !== 'boolean') {
            throw new Error('Invalid device checklist item');
        }
        ids.add(id);
        return { id, text: text.trim(), checked };
    });
    return { device: checklist.device, items };
}

function normalizeName(value) {
    if (typeof value !== 'string' || value.length > PLAN_NAME_LIMIT) return '';
    return value.trim();
}

function isPlanDate(value) {
    if (value === '') return true;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function normalizeResult(result) {
    if (!result || !isRuntimeId(result.planId, 'plan')) return null;
    const { planId, sceneKey } = result;
    if (sceneKey !== undefined && !SCENE_KEYS.includes(sceneKey)) return null;

    const { duration, finalDuration, frameRate, interval, totalFrames } = result;
    const values = { duration, finalDuration, interval, totalFrames };
    if (!FRAME_RATES.includes(frameRate) || !Number.isSafeInteger(totalFrames) ||
        totalFrames <= 0 || interval <= 0 ||
        !Object.values(values).every(value => Number.isFinite(value) && value >= 0)) return null;

    const snapshot = { ...values, frameRate, planId };
    if (sceneKey) snapshot.sceneKey = sceneKey;
    if (result.calculatedFields) {
        snapshot.calculatedFields = {};
        for (const field of FIELDS) {
            if (typeof result.calculatedFields[field] !== 'boolean') return null;
            snapshot.calculatedFields[field] = result.calculatedFields[field];
        }
    }
    if (result.inputValues) {
        snapshot.inputValues = {};
        for (const field of FIELDS) {
            if (snapshot.calculatedFields?.[field] !== false) continue;
            const input = result.inputValues[field];
            if (!Number.isFinite(input) || input <= 0 ||
                (field === 'totalFrames' && !Number.isSafeInteger(input))) return null;
            snapshot.inputValues[field] = input;
        }
    }
    return snapshot;
}

function saveLocalPlan(name, result) {
    const snapshot = normalizeResult(result);
    const normalizedName = normalizeName(name);
    if (!normalizedName || !snapshot) return false;
    const plans = readLocalPlans();
    prependLocalPlan(plans, { name: normalizedName, date: '', snapshot });
    return true;
}

function prependLocalPlan(plans, fields) {
    const id = createRuntimeId('local');
    if (plans.some(plan => plan.id === id)) throw new Error('Duplicate local plan ID');
    writeLocalPlans([{ ...fields, id }, ...plans]);
}

function copyLocalPlan(id) {
    const plans = readLocalPlans();
    const original = plans.find(plan => plan.id === id);
    if (!original) return null;
    const suffix = '（重拍）';
    const baseName = original.name.slice(0, PLAN_NAME_LIMIT - suffix.length).replace(/[\uD800-\uDBFF]$/, '');
    const copy = { name: baseName + suffix, date: '', snapshot: original.snapshot };
    if (original.deviceChecklist) {
        copy.deviceChecklist = {
            device: original.deviceChecklist.device,
            items: original.deviceChecklist.items.map(item => newChecklistItem(item.text))
        };
    }
    prependLocalPlan(plans, copy);
    return original.snapshot;
}

function updateLocalPlanResult(id, result) {
    const snapshot = normalizeResult(result);
    if (!snapshot) throw new Error('Invalid shooting plan result');
    const plans = readLocalPlans();
    const index = plans.findIndex(plan => plan.id === id);
    if (index === -1) return false;
    const [plan] = plans.splice(index, 1);
    writeLocalPlans([{ ...plan, snapshot }, ...plans]);
    return true;
}

function readLocalPlans() {
    const stored = wx.getStorageSync(STORAGE_KEY);
    if (stored === '' || stored == null) return [];
    let records;
    if (stored.schemaVersion === 1) {
        records = [{ id: LEGACY_PLAN_ID, name: stored.name, date: '', snapshot: stored.snapshot }];
    } else if (stored.schemaVersion === SCHEMA_VERSION && Array.isArray(stored.plans)) {
        records = stored.plans;
    } else {
        throw new Error('Invalid saved shooting plan list');
    }

    const ids = new Set();
    return records.map(record => {
        const { id, name, date, snapshot, deviceChecklist } = record || {};
        const normalizedName = normalizeName(name);
        const normalizedSnapshot = normalizeResult(snapshot);
        if (!isRuntimeId(id, 'local') || ids.has(id) || !normalizedName ||
            !isPlanDate(date) || !normalizedSnapshot) {
            throw new Error('Invalid saved shooting plan');
        }
        ids.add(id);
        const plan = { id, name: normalizedName, date, snapshot: normalizedSnapshot };
        if (deviceChecklist !== undefined) plan.deviceChecklist = normalizeDeviceChecklist(deviceChecklist);
        return plan;
    });
}

function writeLocalPlans(plans) {
    wx.setStorageSync(STORAGE_KEY, { schemaVersion: SCHEMA_VERSION, plans });
}

function updateLocalPlan(id, name, date) {
    const normalizedName = normalizeName(name);
    if (!normalizedName || !isPlanDate(date)) return false;
    const plans = readLocalPlans();
    const index = plans.findIndex(plan => plan.id === id);
    if (index === -1) return false;
    plans[index] = { ...plans[index], name: normalizedName, date };
    writeLocalPlans(plans);
    return plans;
}

function deleteLocalPlan(id) {
    const plans = readLocalPlans();
    const remaining = plans.filter(plan => plan.id !== id);
    if (remaining.length !== plans.length) writeLocalPlans(remaining);
    return remaining;
}

function updateLocalPlanChecklist(id, update) {
    const plans = readLocalPlans();
    const plan = plans.find(plan => plan.id === id);
    if (!plan) return plans;
    const updated = update(plan.deviceChecklist);
    if (updated) {
        plan.deviceChecklist = normalizeDeviceChecklist(updated);
        writeLocalPlans(plans);
    }
    return plans;
}

function createLocalPlanChecklist(id, device) {
    const template = DEVICE_TEMPLATES.get(device);
    if (!template) throw new Error('Invalid checklist template');
    return updateLocalPlanChecklist(id, checklist => {
        if (checklist) return;
        return { device, items: template.map(newChecklistItem) };
    });
}

module.exports = {
    PLAN_NAME_LIMIT, CHECKLIST_ITEM_LIMIT, normalizeName, isPlanDate, saveLocalPlan, readLocalPlans,
    updateLocalPlan, deleteLocalPlan, createLocalPlanChecklist, updateLocalPlanChecklist, newChecklistItem,
    copyLocalPlan, updateLocalPlanResult
};
