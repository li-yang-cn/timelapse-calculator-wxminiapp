const { SCENE_KEYS } = require('./util');

const FIRST_SOURCE_KEY = 'growthFirstSource';
const CHANNEL_CAMPAIGNS = new Map([
    ['tutorial', new Map([
        ['sunset', 'sunset'],
        ['clouds', 'clouds'],
        ['stars', 'stars']
    ])],
    ['photo_club', new Map([
        ['sunset_walk', 'sunset'],
        ['sunset_walk_01', 'sunset'],
        ['sunset_walk_02', 'sunset']
    ])],
    ['unknown', new Map()]
]);
const UNKNOWN_SOURCE = Object.freeze({ channel: 'unknown' });

function normalizeSource(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        !Object.prototype.hasOwnProperty.call(value, 'channel')) return;

    const { channel } = value;
    const campaigns = CHANNEL_CAMPAIGNS.get(channel);
    if (!campaigns) return;
    if (!Object.prototype.hasOwnProperty.call(value, 'campaign')) return { channel };
    if (campaigns.has(value.campaign)) return { channel, campaign: value.campaign };
}

function getCampaignScene(params) {
    const source = normalizeSource(params);
    if (!source?.campaign || !Object.prototype.hasOwnProperty.call(params, 'sceneKey')) return;
    const scene = CHANNEL_CAMPAIGNS.get(source.channel).get(source.campaign);
    if (params.sceneKey === scene && SCENE_KEYS.includes(scene)) return scene;
}

function createFirstSourceTracker() {
    let firstObserved;
    let confirmed;
    return (currentSource) => {
        if (confirmed) return confirmed;
        if (!firstObserved) firstObserved = currentSource;

        try {
            confirmed = normalizeSource(wx.getStorageSync(FIRST_SOURCE_KEY));
        } catch {
            // 无法确认是否已有首次来源，下次新入口再读。
            return UNKNOWN_SOURCE;
        }
        if (confirmed) return confirmed;

        try {
            wx.setStorageSync(FIRST_SOURCE_KEY, firstObserved);
            confirmed = firstObserved;
        } catch {
            // 保留本进程首次观测到的来源，下次新入口重试。
        }
        return firstObserved;
    };
}

module.exports = { CHANNEL_CAMPAIGNS, UNKNOWN_SOURCE, normalizeSource, getCampaignScene, createFirstSourceTracker };
