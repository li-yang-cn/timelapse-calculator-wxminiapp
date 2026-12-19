var log = require('../../utils/logs/logs')
const { trackPage } = require('../../utils/events');
const { CALCULATOR_PATH } = require('../../utils/entry');
const { APP_VERSION } = require('../../utils/util');

function getPageTopPadding() {
    try {
        const windowInfo = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
        const statusBarHeight = windowInfo.statusBarHeight || 0;
        return statusBarHeight + 18;
    } catch (e) {
        return 36;
    }
}

Page({
    data: {
        pageTopPadding: 36,
        version: APP_VERSION,
        feedbackScene: '',
        feedbackDraft: null,
        feedbackLimit: 200,
        feedbackStatus: '',
        copying: false,
        tutorials: [
            { sceneKey: 'sunset', name: '日落', tip: '提前架稳设备，把太阳落下前后的光线变化拍进同一段。' },
            { sceneKey: 'clouds', name: '云流动', tip: '选择云层移动明显的时段，用固定机位拍摄。' },
            { sceneKey: 'stars', name: '星空', tip: '选少云、远离灯光的位置，试拍确认星点清晰后再开始。' }
        ]
    },

    onLoad() {
        this.setData({
            pageTopPadding: getPageTopPadding()
        });
    },

    onShow() {
        trackPage(this, 'instructions');
    },

    onHide() {
        this.cancelFeedback();
    },

    openFeedback() {
        this.setData({
            feedbackScene: getApp().globalData.feedbackScene || '未选择',
            feedbackDraft: '',
            feedbackStatus: ''
        });
    },

    editFeedback(e) {
        if (this.data.feedbackDraft === null || this.data.copying) return;
        this.setData({ feedbackDraft: e.detail.value, feedbackStatus: '' });
    },

    cancelFeedback() {
        this.feedbackRequest = null;
        this.setData({ feedbackDraft: null, feedbackStatus: '', copying: false });
    },

    copyFeedback() {
        const { feedbackDraft, feedbackLimit, feedbackScene, version, copying } = this.data;
        if (feedbackDraft === null || copying) return;
        if (!feedbackDraft.trim() || feedbackDraft.length > feedbackLimit) {
            this.setData({ feedbackStatus: `请输入 1 到 ${feedbackLimit} 字的反馈` });
            return;
        }

        // 离开页面后，旧回调不能改写新草稿。
        const request = {};
        this.feedbackRequest = request;
        this.setData({ copying: true });
        const finish = (success) => {
            if (this.feedbackRequest !== request) return;
            this.feedbackRequest = null;
            this.setData({
                copying: false,
                feedbackDraft: success ? null : feedbackDraft,
                feedbackStatus: success ? '已复制，可自行粘贴发送。' : '复制失败，请重试。'
            });
        };
        try {
            wx.setClipboardData({
                data: `延时摄影计算器 v${version}\n场景：${feedbackScene}\n反馈：${feedbackDraft.trim()}`,
                showToast: false,
                success: () => finish(true),
                fail: () => finish(false)
            });
        } catch {
            finish(false);
        }
    },

    openTutorialScene(e) {
        const { sceneKey } = e.currentTarget.dataset;
        const app = getApp();
        const { entryId } = app.globalData.entry;
        if (app.pendingTutorialScene?.entryId === entryId ||
            !this.data.tutorials.some(tutorial => tutorial.sceneKey === sceneKey)) return;

        const request = { sceneKey, entryId };
        app.pendingTutorialScene = request;
        wx.switchTab({
            url: `/${CALCULATOR_PATH}`,
            fail: () => {
                if (app.pendingTutorialScene !== request) return;
                app.pendingTutorialScene = null;
                wx.showToast({ title: '未能打开计算器，请重试', icon: 'none' });
            }
        });
    },

    onReady() {
        log.info(`[TIME]Instraction page is Ready`);
    },
})
