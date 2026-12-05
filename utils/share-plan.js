const { createRuntimeId, isRuntimeId } = require('./entry');

const PREFIX = '/pages/index/index?';
const MAX_PATH_LENGTH = 512;
const INPUT_BASES = [
    ['duration', 'finalDuration'],
    ['duration', 'interval'],
    ['duration', 'totalFrames'],
    ['finalDuration', 'interval'],
    ['interval', 'totalFrames']
];
const EMPTY_INPUTS = { duration: null, finalDuration: null, interval: null, totalFrames: null };
const SCENES = ['manual', 'clouds', 'sunset', 'stars', 'traffic', 'crowd', 'plants'];
const FRAME_RATES = [24, 25, 30, 60];

function parseSharePath(path) {
    if (typeof path !== 'string' || path.length > MAX_PATH_LENGTH || !path.startsWith(PREFIX)) return null;
    const params = new Map();
    for (const pair of path.slice(PREFIX.length).split('&')) {
        const match = /^([a-zA-Z]+)=([a-zA-Z0-9_.-]+)$/u.exec(pair);
        if (!match || match[0] !== pair || params.has(match[1])) return null;
        params.set(match[1], match[2]);
    }
    const sceneKey = params.get('sceneKey');
    const shareBatch = params.get('shareBatch');
    const frameRate = Number(params.get('fps'));
    if (params.size !== 6 || params.get('v') !== '1' || !SCENES.includes(sceneKey) ||
        !isRuntimeId(shareBatch, 'share') || !FRAME_RATES.includes(frameRate) ||
        String(frameRate) !== params.get('fps')) return null;

    const basis = INPUT_BASES.find(fields => fields.every(field => params.has(field)));
    if (!basis) return null;
    const inputs = { ...EMPTY_INPUTS, frameRate };
    for (const field of basis) {
        const raw = params.get(field);
        const value = Number(raw);
        if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:e-[0-9]+)?$/.test(raw) ||
            !(value > 0 && value <= Number.MAX_SAFE_INTEGER) ||
            (field === 'totalFrames' && !Number.isSafeInteger(value))) return null;
        inputs[field] = value;
    }
    return { sceneKey, shareBatch, inputs, providedFields: basis };
}

function hasShareQuery(query) {
    return query && ['v', 'shareBatch'].some(key => Object.prototype.hasOwnProperty.call(query, key));
}

function parseShareQuery(query) {
    const entries = Object.entries(query);
    if (entries.length !== 6 || entries.some(([key, value]) =>
        typeof value !== 'string' || key.length + value.length > MAX_PATH_LENGTH ||
        /[^a-zA-Z]/.test(key) || /[^a-zA-Z0-9_.-]/.test(value))) return null;
    return parseSharePath(PREFIX + entries.map(([key, value]) => key + '=' + value).join('&'));
}

function createSharePath(record, solve, shareBatch = createRuntimeId('share')) {
    if (!record) return null;
    const original = record.inputValues || record;
    for (const basis of INPUT_BASES) {
        if (basis.some(field => record.calculatedFields && record.calculatedFields[field])) continue;
        const query = basis.map(field => field + '=' + Number(original[field])).join('&');
        const path = PREFIX + 'v=1&sceneKey=' + (record.sceneKey || 'manual') +
            '&shareBatch=' + shareBatch + '&fps=' + record.frameRate + '&' + query;
        const snapshot = parseSharePath(path);
        if (!snapshot) continue;
        const result = solve(snapshot.inputs);
        if (result.isValid && Object.keys(result.values).every(field =>
            result.values[field] === Number(record[field]))) return path;
    }
    return null;
}

module.exports = { INPUT_BASES, FRAME_RATES, parseSharePath, parseShareQuery, hasShareQuery, createSharePath };
