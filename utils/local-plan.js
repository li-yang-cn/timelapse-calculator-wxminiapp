const { isRuntimeId } = require('./entry');
const { FRAME_RATES } = require('./share-plan');
const { SCENE_KEYS } = require('./util');

const STORAGE_KEY = 'savedShootingPlan';
const PLAN_NAME_LIMIT = 40;
const SCHEMA_VERSION = 1;
const FIELDS = ['duration', 'finalDuration', 'interval', 'totalFrames'];

function normalizeName(value) {
    if (typeof value !== 'string' || value.length > PLAN_NAME_LIMIT) return '';
    return value.trim();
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
    wx.setStorageSync(STORAGE_KEY, { schemaVersion: SCHEMA_VERSION, name: normalizedName, snapshot });
    return true;
}

function readLocalPlan() {
    const stored = wx.getStorageSync(STORAGE_KEY);
    if (stored === '' || stored == null) return null;
    if (stored.schemaVersion === SCHEMA_VERSION) {
        const name = normalizeName(stored.name);
        const snapshot = normalizeResult(stored.snapshot);
        if (name && snapshot) return { name, snapshot };
    }
    throw new Error('Invalid saved shooting plan');
}

module.exports = { PLAN_NAME_LIMIT, normalizeName, saveLocalPlan, readLocalPlan };
