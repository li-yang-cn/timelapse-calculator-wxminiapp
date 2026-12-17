var log = require('../../utils/logs/logs')
const { trackPage } = require('../../utils/events');
const { CALCULATOR_PATH } = require('../../utils/entry');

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
