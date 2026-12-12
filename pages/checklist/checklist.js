var log = require('../../utils/logs/logs')
const { trackPage } = require('../../utils/events');
const { CALCULATOR_PATH } = require('../../utils/entry');
const {
    PLAN_NAME_LIMIT, CHECKLIST_ITEM_LIMIT, normalizeName, isPlanDate, readLocalPlans, updateLocalPlan,
    deleteLocalPlan, createLocalPlanChecklist, updateLocalPlanChecklist, newChecklistItem
} = require('../../utils/local-plan');

const LEGACY_CHECKLIST_KEY = 'plannedEventChecklist';
const CHECKLIST_PLAN_KEY = 'shootingChecklistPlan';
const CHECKLIST_MIGRATED_KEY = 'plannedEventChecklistMigrated';
const CHECKLIST_PLAN_ID = 'plan_legacy_checklist';
const CHECKLIST_PLAN_VERSION = 1;

const DEFAULT_CHECKLIST = [{
        type: '拍摄设备',
        items: [{
                text: '主相机或主手机已充电并可正常拍摄',
                checked: false
            },
            {
                text: '备用相机或备用手机已准备',
                checked: false
            },
            {
                text: '已清洁镜头、传感器或手机摄像头',
                checked: false
            },
            {
                text: '已关闭不必要的通知、自动锁屏和省电限制',
                checked: false
            }
        ]
    },
    {
        type: '镜头与滤镜',
        items: [{
                text: '已选择适合构图的镜头或手机焦段',
                checked: false
            },
            {
                text: 'ND 滤镜、CPL 滤镜或转接环已带齐',
                checked: false
            },
            {
                text: '镜头盖、遮光罩、清洁布和气吹已准备',
                checked: false
            }
        ]
    },
    {
        type: '支撑设备',
        items: [{
                text: '三脚架、云台或手机夹已检查锁紧',
                checked: false
            },
            {
                text: '快装板、螺丝、转接头已带齐',
                checked: false
            },
            {
                text: '沙袋、配重或防风固定方案已准备',
                checked: false
            }
        ]
    },
    {
        type: '运动控制设备',
        items: [{
                text: '滑轨、云台电机或稳定器已充电',
                checked: false
            },
            {
                text: '运动控制轨迹、速度和方向已预设',
                checked: false
            },
            {
                text: '控制器、连接线和遥控器已测试',
                checked: false
            }
        ]
    },
    {
        type: '供电设备',
        items: [{
                text: '相机电池、手机移动电源和充电线已带齐',
                checked: false
            },
            {
                text: '外接供电方案已测试并可持续覆盖拍摄时长',
                checked: false
            },
            {
                text: '低温或长时间拍摄的保温、防水措施已准备',
                checked: false
            }
        ]
    },
    {
        type: '存储设备',
        items: [{
                text: '存储卡或手机剩余空间足够',
                checked: false
            },
            {
                text: '备用存储卡、读卡器或移动硬盘已准备',
                checked: false
            },
            {
                text: '重要素材已提前备份，存储卡可安全格式化',
                checked: false
            }
        ]
    },
    {
        type: '现场辅助设备',
        items: [{
                text: '头灯、手电、雨具、防晒或保暖用品已准备',
                checked: false
            },
            {
                text: '拍摄点位、天气、日出日落或银河时间已确认',
                checked: false
            },
            {
                text: '必要许可、交通路线和现场安全风险已确认',
                checked: false
            }
        ]
    }
];

function cloneChecklist(checklist) {
    return JSON.parse(JSON.stringify(checklist));
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function getPageTopPadding() {
    try {
        const windowInfo = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
        const statusBarHeight = windowInfo.statusBarHeight || 0;
        return statusBarHeight + 18;
    } catch (e) {
        return 36;
    }
}

function normalizeChecklist(checklist) {
    if (!Array.isArray(checklist)) {
        return cloneChecklist(DEFAULT_CHECKLIST);
    }

    return checklist.map((group, groupIndex) => {
        const safeGroup = isPlainObject(group) ? group : {};
        const fallback = DEFAULT_CHECKLIST[groupIndex] || {
            type: '其他设备',
            items: []
        };
        const items = Array.isArray(safeGroup.items) ? safeGroup.items : [];
        return {
            type: typeof safeGroup.type === 'string' && safeGroup.type.trim() ? safeGroup.type : fallback.type,
            items: items.filter((item) => {
                return item && typeof item.text === 'string' && item.text.trim();
            }).map((item) => {
                return {
                    text: item.text.trim(),
                    checked: !!item.checked
                };
            })
        };
    }).filter((group) => {
        return group.type && Array.isArray(group.items);
    }).map((group) => {
        return Object.assign({}, group, {
            isEmpty: group.items.length === 0
        });
    });
}

function getSelectedCategoryName(categoryNames, selectedCategoryIndex) {
    if (!Array.isArray(categoryNames) || categoryNames.length === 0) {
        return '选择分类';
    }

    return categoryNames[selectedCategoryIndex] || categoryNames[0];
}

function serializeChecklist(checklist) {
    return normalizeChecklist(checklist).map((group) => {
        return {
            type: group.type,
            items: group.items
        };
    });
}

function createChecklistPlan(name, date, checklist) {
    return {
        schemaVersion: CHECKLIST_PLAN_VERSION,
        planId: CHECKLIST_PLAN_ID,
        name: typeof name === 'string' ? name : '',
        date: typeof date === 'string' ? date : '',
        snapshot: null,
        checklist: serializeChecklist(checklist)
    };
}

function readChecklistPlan() {
    const plan = wx.getStorageSync(CHECKLIST_PLAN_KEY);
    if (plan == null || plan === '') return null;
    if (plan.schemaVersion !== CHECKLIST_PLAN_VERSION || plan.planId !== CHECKLIST_PLAN_ID ||
        typeof plan.name !== 'string' || typeof plan.date !== 'string' || plan.snapshot !== null ||
        !Array.isArray(plan.checklist) || !plan.checklist.every(group =>
            group && typeof group.type === 'string' && group.type.trim() &&
            Array.isArray(group.items) && group.items.every(item =>
                item && typeof item.text === 'string' && item.text.trim() && typeof item.checked === 'boolean'
            )
        )) {
        throw new Error('Invalid shooting checklist plan');
    }
    return createChecklistPlan(plan.name, plan.date, plan.checklist);
}

function loadChecklistPlan() {
    if (wx.getStorageSync(CHECKLIST_MIGRATED_KEY) === true) {
        const plan = readChecklistPlan();
        if (!plan) throw new Error('Missing migrated shooting checklist plan');
        return { plan, toMigrate: null };
    }

    const legacy = wx.getStorageSync(LEGACY_CHECKLIST_KEY);
    if (isPlainObject(legacy) &&
        (typeof legacy.eventName === 'string' || typeof legacy.eventDate === 'string' || Array.isArray(legacy.checklist))) {
        const plan = createChecklistPlan(legacy.eventName, legacy.eventDate, legacy.checklist);
        return { plan, toMigrate: plan };
    }
    return { plan: readChecklistPlan(), toMigrate: null };
}

Page({
    data: {
        storageNotice: '拍摄计划和清单仅保存在当前设备。清理缓存、删除小程序或更换设备后，数据可能丢失。',
        savedPlans: [],
        savedPlansUnavailable: false,
        planDraft: null,
        planNameLimit: PLAN_NAME_LIMIT,
        openDeviceChecklistId: '',
        deviceItemText: '',
        deviceItemLimit: CHECKLIST_ITEM_LIMIT,
        checklistReady: false,
        checklistStorageError: '',
        eventName: '',
        eventDate: '',
        checklist: cloneChecklist(DEFAULT_CHECKLIST),
        categoryNames: DEFAULT_CHECKLIST.map((group) => group.type),
        selectedCategoryName: DEFAULT_CHECKLIST[0].type,
        selectedCategoryIndex: 0,
        newItemText: '',
        pageTopPadding: 36
    },

    onReady() {
        log.info(`[TIME]Checklist page is Ready`);
    },

    onLoad() {
        this.loadChecklist();
    },

    onShow() {
        trackPage(this, 'checklist');
        this.loadSavedPlans();
    },

    loadSavedPlans() {
        try {
            const savedPlans = readLocalPlans();
            const { planDraft, openDeviceChecklistId, deviceItemText } = this.data;
            const checklistStillOpen = savedPlans.some(plan => plan.id === openDeviceChecklistId);
            this.setData({
                savedPlans,
                savedPlansUnavailable: false,
                planDraft: savedPlans.some(plan => plan.id === planDraft?.id) ? planDraft : null,
                openDeviceChecklistId: checklistStillOpen ? openDeviceChecklistId : '',
                deviceItemText: checklistStillOpen ? deviceItemText : ''
            });
        } catch {
            this.setData({ savedPlans: [], savedPlansUnavailable: true });
        }
    },

    editSavedPlan(e) {
        const plan = this.data.savedPlans.find(plan => plan.id === e.currentTarget.dataset.planId);
        if (!plan || this.data.planDraft) return;
        this.setData({ planDraft: { id: plan.id, name: plan.name, date: plan.date } });
    },

    editSavedPlanName(e) {
        if (this.data.planDraft) this.setData({ planDraft: { ...this.data.planDraft, name: e.detail.value } });
    },

    editSavedPlanDate(e) {
        if (this.data.planDraft) this.setData({ planDraft: { ...this.data.planDraft, date: e.detail.value } });
    },

    clearSavedPlanDate() {
        if (this.data.planDraft) this.setData({ planDraft: { ...this.data.planDraft, date: '' } });
    },

    cancelSavedPlanEdit() {
        this.setData({ planDraft: null });
    },

    saveSavedPlanEdit() {
        const draft = this.data.planDraft;
        if (!draft) return;
        if (!normalizeName(draft.name)) {
            wx.showToast({ title: '请输入 1–40 字的计划名称', icon: 'none' });
            return;
        }
        if (!isPlanDate(draft.date)) {
            wx.showToast({ title: '请选择有效日期', icon: 'none' });
            return;
        }
        try {
            const savedPlans = updateLocalPlan(draft.id, draft.name, draft.date);
            if (!savedPlans) {
                this.loadSavedPlans();
                wx.showToast({ title: '此计划已删除', icon: 'none' });
                return;
            }
            this.setData({ savedPlans, planDraft: null });
        } catch {
            wx.showToast({ title: '保存失败，请重试', icon: 'none' });
        }
    },

    confirmDeleteSavedPlan(e) {
        const plan = this.data.savedPlans.find(plan => plan.id === e.currentTarget.dataset.planId);
        if (!plan) return;
        wx.showModal({
            title: '删除拍摄计划',
            content: `确认删除“${plan.name}”？`,
            confirmText: '删除',
            success: ({ confirm }) => {
                if (!confirm) return;
                try {
                    const savedPlans = deleteLocalPlan(plan.id);
                    const draft = this.data.planDraft;
                    this.setData({ savedPlans, planDraft: draft?.id === plan.id ? null : draft });
                    if (this.data.openDeviceChecklistId === plan.id) {
                        this.setData({ openDeviceChecklistId: '', deviceItemText: '' });
                    }
                } catch {
                    wx.showToast({ title: '删除失败，请重试', icon: 'none' });
                }
            }
        });
    },

    toggleDeviceChecklist(e) {
        const { planId } = e.currentTarget.dataset;
        const isOpen = this.data.openDeviceChecklistId === planId;
        this.setData({ openDeviceChecklistId: isOpen ? '' : planId, deviceItemText: '' });
    },

    selectDeviceTemplate(e) {
        const { planId, device } = e.currentTarget.dataset;
        this.saveDeviceChecklist(() => createLocalPlanChecklist(planId, device));
    },

    editDeviceItem(e) {
        this.setData({ deviceItemText: e.detail.value });
    },

    addDeviceItem(e) {
        const { planId } = e.currentTarget.dataset;
        const text = this.data.deviceItemText.trim();
        if (planId !== this.data.openDeviceChecklistId) return;
        if (!text || text.length > CHECKLIST_ITEM_LIMIT) {
            wx.showToast({ title: '请输入 1–100 字的检查项', icon: 'none' });
            return;
        }
        this.saveDeviceChecklist(() => updateLocalPlanChecklist(planId, checklist => {
            if (!checklist) return;
            return { ...checklist, items: [...checklist.items, newChecklistItem(text)] };
        }), { deviceItemText: '' });
    },

    toggleDeviceItem(e) {
        const { planId, itemId } = e.currentTarget.dataset;
        this.saveDeviceChecklist(() => updateLocalPlanChecklist(planId, checklist => {
            const item = checklist?.items.find(item => item.id === itemId);
            if (!item) return;
            item.checked = !item.checked;
            return checklist;
        }));
    },

    deleteDeviceItem(e) {
        const { planId, itemId } = e.currentTarget.dataset;
        const plan = this.data.savedPlans.find(plan => plan.id === planId);
        const item = plan?.deviceChecklist?.items.find(item => item.id === itemId);
        if (!item) return;
        wx.showModal({
            title: '删除检查项',
            content: `确认删除“${item.text}”？`,
            confirmText: '删除',
            success: ({ confirm }) => {
                if (!confirm) return;
                this.saveDeviceChecklist(() => updateLocalPlanChecklist(planId, checklist => {
                    if (!checklist?.items.some(item => item.id === itemId)) return;
                    return { ...checklist, items: checklist.items.filter(item => item.id !== itemId) };
                }));
            }
        });
    },

    saveDeviceChecklist(save, patch) {
        try {
            const savedPlans = save();
            this.setData({ savedPlans, ...patch });
        } catch {
            wx.showToast({ title: '检查项保存失败，请重试', icon: 'none' });
        }
    },

    reuseSavedPlan(e) {
        const app = getApp();
        const plan = this.data.savedPlans.find(plan => plan.id === e.currentTarget.dataset.planId);
        const snapshot = plan?.snapshot;
        if (!snapshot || app.pendingLocalPlan) return;
        app.pendingLocalPlan = snapshot;
        wx.switchTab({
            url: `/${CALCULATOR_PATH}`,
            fail: () => {
                if (app.pendingLocalPlan !== snapshot) return;
                app.pendingLocalPlan = null;
                wx.showToast({ title: '未能打开计算器，请重试', icon: 'none' });
            }
        });
    },

    loadChecklist() {
        let state;
        try {
            state = loadChecklistPlan();
        } catch {
            this.setData({
                checklistStorageError: '暂时无法读取清单计划，请重试。',
                pageTopPadding: getPageTopPadding()
            });
            return;
        }

        const { plan, toMigrate } = state;
        this.checklistToMigrate = toMigrate;
        const checklist = normalizeChecklist(plan?.checklist);
        const categoryNames = checklist.map((group) => group.type);
        this.setData({
            checklistReady: true,
            eventName: plan?.name || '',
            eventDate: plan?.date || '',
            checklist,
            categoryNames,
            selectedCategoryIndex: 0,
            selectedCategoryName: getSelectedCategoryName(categoryNames, 0),
            pageTopPadding: getPageTopPadding()
        });
        this.retryChecklistStorage();
    },

    finishChecklistMigration() {
        const plan = this.checklistToMigrate;
        if (!plan) return;

        wx.setStorageSync(CHECKLIST_PLAN_KEY, plan);
        if (JSON.stringify(readChecklistPlan()) !== JSON.stringify(plan)) {
            throw new Error('Shooting checklist plan read-back mismatch');
        }
        wx.setStorageSync(CHECKLIST_MIGRATED_KEY, true);
        if (wx.getStorageSync(CHECKLIST_MIGRATED_KEY) !== true) {
            throw new Error('Shooting checklist migration marker was not saved');
        }
        this.checklistToMigrate = null;
    },

    retryChecklistStorage() {
        if (!this.data.checklistReady) {
            this.loadChecklist();
            return;
        }
        if (this.checklistDirty) {
            this.saveChecklist();
            return;
        }
        try {
            this.finishChecklistMigration();
            this.setData({ checklistStorageError: '' });
        } catch {
            this.setData({ checklistStorageError: '旧清单仍可查看，迁移未完成，请重试。' });
        }
    },

    saveChecklist() {
        this.checklistDirty = true;
        try {
            this.finishChecklistMigration();
            const { eventName, eventDate, checklist } = this.data;
            wx.setStorageSync(CHECKLIST_PLAN_KEY, createChecklistPlan(eventName, eventDate, checklist));
            if (this.removeLegacyChecklist) {
                wx.removeStorageSync(LEGACY_CHECKLIST_KEY);
                this.removeLegacyChecklist = false;
            }
            this.checklistDirty = false;
            this.setData({ checklistStorageError: '' });
        } catch {
            this.setData({ checklistStorageError: '清单计划保存失败，当前编辑仍在此页，请重试。' });
            wx.showToast({
                title: '保存失败，请稍后重试',
                icon: 'none'
            });
        }
    },

    eventNameChange(e) {
        this.setData({
            eventName: e.detail.value
        }, () => {
            this.saveChecklist();
        });
    },

    eventDateChange(e) {
        this.setData({
            eventDate: e.detail.value
        }, () => {
            this.saveChecklist();
        });
    },

    categoryChange(e) {
        const selectedCategoryIndex = Number(e.detail.value);
        this.setData({
            selectedCategoryIndex,
            selectedCategoryName: getSelectedCategoryName(this.data.categoryNames, selectedCategoryIndex)
        });
    },

    newItemChange(e) {
        this.setData({
            newItemText: e.detail.value
        });
    },

    addItem() {
        const text = (this.data.newItemText || '').trim();
        if (!text) {
            wx.showToast({
                title: '请先输入检查项',
                icon: 'none'
            });
            return;
        }

        const groupIndex = this.data.selectedCategoryIndex;
        const group = this.data.checklist[groupIndex];
        if (!group || !Array.isArray(group.items)) {
            wx.showToast({
                title: '请选择有效分类',
                icon: 'none'
            });
            return;
        }

        const items = group.items.concat({
            text,
            checked: false
        });
        const checklist = this.data.checklist.slice();
        checklist[groupIndex] = Object.assign({}, group, {
            items,
            isEmpty: items.length === 0
        });
        this.setData({
            checklist,
            newItemText: ''
        }, () => {
            this.saveChecklist();
        });
    },

    toggleItem(e) {
        const groupIndex = Number(e.currentTarget.dataset.groupIndex);
        const itemIndex = Number(e.currentTarget.dataset.itemIndex);
        const group = this.data.checklist[groupIndex];
        const item = group && Array.isArray(group.items) && group.items[itemIndex];
        if (!item) {
            return;
        }

        const checklist = this.data.checklist.slice();
        const items = group.items.slice();
        items[itemIndex] = Object.assign({}, item, {
            checked: !item.checked
        });
        checklist[groupIndex] = Object.assign({}, group, {
            items,
            isEmpty: items.length === 0
        });
        this.setData({
            checklist
        }, () => {
            this.saveChecklist();
        });
    },

    deleteItem(e) {
        const groupIndex = Number(e.currentTarget.dataset.groupIndex);
        const itemIndex = Number(e.currentTarget.dataset.itemIndex);
        const group = this.data.checklist[groupIndex];
        if (!group || !Array.isArray(group.items) || !group.items[itemIndex]) {
            return;
        }

        wx.showModal({
            title: '删除检查项',
            content: `确认删除“${group.items[itemIndex].text}”？`,
            confirmText: '删除',
            success: (res) => {
                if (!res.confirm) {
                    return;
                }
                const items = group.items.filter((item, index) => index !== itemIndex);
                const checklist = this.data.checklist.slice();
                checklist[groupIndex] = Object.assign({}, group, {
                    items,
                    isEmpty: items.length === 0
                });
                this.setData({
                    checklist
                }, () => {
                    this.saveChecklist();
                });
            }
        });
    },

    resetChecklist() {
        wx.showModal({
            title: '恢复默认清单',
            content: '会覆盖当前事件清单和勾选状态，是否继续？',
            confirmText: '恢复',
            success: (res) => {
                if (!res.confirm) {
                    return;
                }
                const checklist = cloneChecklist(DEFAULT_CHECKLIST);
                const categoryNames = checklist.map((group) => group.type);
                const selectedCategoryIndex = 0;
                this.setData({
                    checklist,
                    categoryNames,
                    selectedCategoryIndex,
                    selectedCategoryName: getSelectedCategoryName(categoryNames, selectedCategoryIndex),
                    newItemText: ''
                }, () => {
                    this.saveChecklist();
                });
            }
        });
    },

    clearChecklist() {
        wx.showModal({
            title: '删除当前清单',
            content: '会删除本地保存的事件名称、日期和勾选状态，并恢复默认清单，是否继续？',
            confirmText: '删除',
            success: (res) => {
                if (!res.confirm) {
                    return;
                }
                this.removeLegacyChecklist = true;
                const checklist = cloneChecklist(DEFAULT_CHECKLIST);
                const categoryNames = checklist.map((group) => group.type);
                const selectedCategoryIndex = 0;
                this.setData({
                    eventName: '',
                    eventDate: '',
                    checklist,
                    categoryNames,
                    selectedCategoryIndex,
                    selectedCategoryName: getSelectedCategoryName(categoryNames, selectedCategoryIndex),
                    newItemText: ''
                }, () => {
                    this.saveChecklist();
                });
            }
        });
    }
});
