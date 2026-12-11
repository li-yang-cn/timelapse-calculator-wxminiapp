const { createRuntimeId, isRuntimeId } = require('./entry');
const { FRAME_RATES } = require('./share-plan');
const { SCENE_KEYS } = require('./util');

const STORAGE_KEY = 'savedShootingPlan';
const PLAN_NAME_LIMIT = 40;
const SCHEMA_VERSION = 2;
const LEGACY_PLAN_ID = 'local_legacy_plan_1';
const FIELDS = ['duration', 'finalDuration', 'interval', 'totalFrames'];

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
    const id = createRuntimeId('local');
    if (plans.some(plan => plan.id === id)) throw new Error('Duplicate local plan ID');
    writeLocalPlans([{ id, name: normalizedName, date: '', snapshot }, ...plans]);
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
        const { id, name, date, snapshot } = record || {};
        const normalizedName = normalizeName(name);
        const normalizedSnapshot = normalizeResult(snapshot);
        if (!isRuntimeId(id, 'local') || ids.has(id) || !normalizedName ||
            !isPlanDate(date) || !normalizedSnapshot) {
            throw new Error('Invalid saved shooting plan');
        }
        ids.add(id);
        return { id, name: normalizedName, date, snapshot: normalizedSnapshot };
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

module.exports = {
    PLAN_NAME_LIMIT, normalizeName, isPlanDate, saveLocalPlan, readLocalPlans, updateLocalPlan, deleteLocalPlan
};
