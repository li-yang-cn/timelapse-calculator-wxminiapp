const { trackEvent } = require('./utils/events');
const { CALCULATOR_PATH, createRuntimeId, normalizeEntry, externalEntryKey } = require('./utils/entry');
const { UNKNOWN_SOURCE, normalizeSource, getCampaignScene, createFirstSourceTracker } = require('./utils/attribution');

const { parseShareQuery, hasShareQuery } = require('./utils/share-plan');

function readForegroundEntry(options) {
    const entry = normalizeEntry(options);
    const query = options && options.query;
    const share = entry.path === CALCULATOR_PATH && hasShareQuery(query)
        ? { snapshot: parseShareQuery(query) } : null;
    const campaignScene = entry.path === CALCULATOR_PATH && !share ? getCampaignScene(entry.params) : undefined;
    const key = externalEntryKey(entry);
    return { entry, share, campaignScene, key: share ? JSON.stringify([key, share]) : key };
}

const SESSION_TIMEOUT_MS = 30 * 60 * 1000;

App({
    onLaunch(options) {
        this.backgroundedAt = null;
        this.getFirstSource = createFirstSourceTracker();
        const { entry, key, campaignScene } = readForegroundEntry(options);
        this.lastExternalEntryKey = key;
        this.hasResumed = false;
        this.openEntry({ ...entry, path: entry.path || CALCULATOR_PATH }, 'cold_start', { campaignScene });

        try {
            const storedLogs = wx.getStorageSync('logs');
            const logs = Array.isArray(storedLogs) ? storedLogs : [];
            logs.unshift(Date.now());
            wx.setStorageSync('logs', logs);
        } catch {
            // 本地存储不可用时仍可启动小程序。
        }

        // 登录
        wx.login({
            success: res => {
                // 发送 res.code 到后台换取 openId, sessionKey, unionId
            }
        })
    },
    onShow(options) {
        // 冷启动后的首次 onShow 和连续前台回调都没有经过 onHide。
        if (this.backgroundedAt === null) return;

        const elapsed = Date.now() - this.backgroundedAt;
        this.backgroundedAt = null;
        this.hasResumed = true;
        const { entry, key, share, campaignScene } = readForegroundEntry(options);
        const newExternalEntry = key !== null && key !== this.lastExternalEntryKey;
        this.lastExternalEntryKey = key;

        if (newExternalEntry) {
            this.openEntry(entry, 'external_entry', { share, campaignScene });
        } else if (elapsed >= SESSION_TIMEOUT_MS) {
            this.openEntry({ ...entry, params: {} }, 'background_timeout');
        }
    },
    onHide() {
        if (this.backgroundedAt === null) this.backgroundedAt = Date.now();
    },
    openEntry(entry, reason, { share = null, campaignScene } = {}) {
        const sessionId = createRuntimeId('s');
        const entryId = createRuntimeId('e');
        const currentSource = normalizeSource(entry.params) || UNKNOWN_SOURCE;
        const firstSource = this.getFirstSource(currentSource);
        this.pendingShare = share && { ...share, entryId };
        this.pendingCampaignScene = campaignScene;
        this.globalData.sessionId = sessionId;
        this.globalData.entry = { ...entry, entryId, reason };
        trackEvent('entry_open', 'app', this.globalData, {
            reason,
            path: entry.path,
            platformScene: entry.platformScene,
            currentSource,
            firstSource,
            sceneKey: campaignScene
        });
    },
    globalData: {
        userInfo: null,
        sessionId: '',
        entry: null
    }
})
