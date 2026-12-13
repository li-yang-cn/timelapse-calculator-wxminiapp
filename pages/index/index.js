var log = require('../../utils/logs/logs')
const { APP_VERSION } = require('../../utils/util');
const { trackPage, getEnvironment } = require('../../utils/events');
const { createRuntimeId, isRuntimeId } = require('../../utils/entry');
const {
    PLAN_NAME_LIMIT, normalizeName, saveLocalPlan, readLocalPlans, copyLocalPlan, updateLocalPlanResult
} = require('../../utils/local-plan');

const FRAME_CONSISTENCY_TOLERANCE = 1;
const RECENT_PLAN_LIMIT = 3;
const INPUT_RULES = {
    duration: { label: '拍摄时长' },
    finalDuration: { label: '成片时长' },
    interval: { label: '拍摄间隔' },
    totalFrames: { label: '总张数', integer: true }
};
const { INPUT_BASES, FRAME_RATES, createSharePath, parseSharePath, parseShareQuery, hasShareQuery } = require('../../utils/share-plan');
const FIELD_UNITS = { duration: '分', finalDuration: '秒', interval: '秒', totalFrames: '张' };
const EMPTY_INPUT_HINT = '先填写拍摄时长和成片时长，即可算出拍摄间隔和张数。';

Page({
    data: {
        duration: '', // 拍摄时长（分钟）
        finalDuration: '', // 成片时长（秒）
        frameRate: 25, // 帧速率（fps），默认为25
        interval: '', // 拍摄间隔（秒）
        totalFrames: '', // 总张数
        frameRates: FRAME_RATES, // 可选帧速率
        frameRateIndex: 1, // 默认帧速率索引
        presets: [{
                emoji: '☁️',
                sceneKey: 'clouds',
                name: '云流动',
                duration: 60,
                finalDuration: 12,
                frameRate: 25,
                intervalRange: '8-15秒',
                note: '适合云层移动明显的白天场景'
            },
            {
                emoji: '🌇',
                sceneKey: 'sunset',
                name: '日落',
                duration: 90,
                finalDuration: 15,
                frameRate: 25,
                intervalRange: '10-20秒',
                note: '适合太阳落山前后光线变化'
            },
            {
                emoji: '🌌',
                sceneKey: 'stars',
                name: '星空',
                duration: 180,
                finalDuration: 12,
                frameRate: 25,
                intervalRange: '30-40秒',
                note: '晴朗少云、远离灯光，建议手动对焦'
            },
            {
                emoji: '🚗',
                sceneKey: 'traffic',
                name: '车流',
                duration: 10,
                finalDuration: 10,
                frameRate: 25,
                intervalRange: '1-3秒',
                note: '适合城市道路和高架夜景'
            },
            {
                emoji: '🚶',
                sceneKey: 'crowd',
                name: '人群',
                duration: 15,
                finalDuration: 10,
                frameRate: 25,
                intervalRange: '2-5秒',
                note: '适合广场、展会和街区流动'
            },
            {
                emoji: '🌱',
                sceneKey: 'plants',
                name: '植物',
                duration: 720,
                finalDuration: 12,
                frameRate: 25,
                intervalRange: '60-300秒',
                note: '适合长周期固定机位拍摄'
            }
        ],
        conflict: null,
        riskAcknowledged: false,
        moreScenesExpanded: false,
        advancedExpanded: false,
        inputHint: EMPTY_INPUT_HINT,
        selectedPresetIndex: null,
        selectedPreset: null,
        history: [],
        historyIsEmpty: true,
        historyExpanded: false,
        lastResult: null,
        planNameDraft: null,
        planNameLimit: PLAN_NAME_LIMIT,
        recentPlans: [],
        recentPlansUnavailable: false,
        planBeingRecalculated: null,
        shareImageGenerating: false,
        pendingShare: null,
        developerTools: false,
        selfTestPath: '',
        riskWarnings: [],
        calculatedFields: {
            duration: false,
            finalDuration: false,
            interval: false,
            totalFrames: false
        },
        userInputs: {
            duration: false,
            finalDuration: false,
            interval: false,
            totalFrames: false,
            frameRate: false,
        },
        isCalculated: false, // 是否已经计算
        showResetButton: false // 是否显示重置按钮
    },
    track(event, payload) {
        trackPage(this, 'index', event, payload);
    },

    getCurrentProvidedFields(data = this.data) {
        return Object.keys(INPUT_RULES).filter((field) => {
            if (data.isCalculated && data.calculatedFields[field]) {
                return false;
            }
            const value = data[field];
            return value != null && String(value).trim() !== '';
        });
    },

    getMissingInput(providedFields) {
        if (providedFields.length === 0) {
            return { code: 'insufficient_parameters', message: EMPTY_INPUT_HINT };
        }

        const missingByBasis = INPUT_BASES.map((basis) =>
            basis.filter((field) => !providedFields.includes(field))
        );
        if (missingByBasis.some((missing) => missing.length === 0)) {
            return null;
        }

        const options = new Set(missingByBasis.filter((missing) => missing.length === 1)
            .map(([field]) => INPUT_RULES[field].label));
        return {
            code: providedFields.length === 1 ? 'insufficient_parameters' : 'missing_capture_parameter',
            message: `再填写${[...options].join('或')}即可计算。`
        };
    },

    updateInputs(patch) {
        this.stopRiskObserver();
        const providedFields = this.getCurrentProvidedFields({ ...this.data, ...patch });
        const missing = this.getMissingInput(providedFields);
        this.setData({ conflict: null, planNameDraft: null, ...patch, inputHint: missing ? missing.message : '' });
    },

    showResetForFailedCalculation() {
        if (this.getCurrentProvidedFields().length > 0) {
            this.setData({
                showResetButton: true
            });
        }
    },

    reportCalculationFailure(failure, options) {
        const settings = options || {};
        if (failure.hasConflict) {
            this.offerConflictResolution(failure, settings);
            return;
        }
        wx.showToast({
            title: failure.message,
            icon: 'none'
        });
        if (settings.source === 'manual') {
            this.setData({ inputHint: '' });
            this.showResetForFailedCalculation();
        }
        this.track('calculate_failed', Object.assign({
            source: settings.source,
            reason: failure.code,
            providedFields: settings.providedFields || []
        }, settings.context || {}));
    },

    offerConflictResolution(failure, settings) {
        const { providedFields, source } = settings;
        const choices = [];
        for (const basisFields of INPUT_BASES) {
            if (!basisFields.every((field) => providedFields.includes(field))) continue;
            const inputs = this.getParsedInputs(basisFields);
            const result = this.resolveCalculation(inputs.values);
            if (!result.isValid) continue;
            const changes = Object.keys(INPUT_RULES).filter((field) => !basisFields.includes(field)).map((field) => {
                const unit = FIELD_UNITS[field];
                const before = providedFields.includes(field) ? this.data[field] + unit : '未填';
                return `${INPUT_RULES[field].label}：${before} → ${result.values[field]}${unit}`;
            });
            choices.push({ basisFields, label: basisFields.map((field) => INPUT_RULES[field].label).join('和'), changes });
        }
        const payload = { source, reason: failure.code, providedFields, planId: createRuntimeId('plan') };
        this.setData({ conflict: { message: failure.message, choices, payload }, showResetButton: true });
        this.track('calculate_conflict_prompt', payload);
    },

    cancelConflict() {
        const conflict = this.data.conflict;
        if (!conflict) return;
        this.track('calculate_conflict_resolution', { ...conflict.payload, action: 'reject' });
        this.setData({ conflict: null });
    },

    chooseConflictBasis(e) {
        const conflict = this.data.conflict;
        const choice = conflict && conflict.choices[e.currentTarget.dataset.index];
        if (!choice) return;
        const { basisFields } = choice;
        const parsed = this.getParsedInputs(basisFields);
        const result = this.resolveCalculation(parsed.values);
        this.track('calculate_conflict_resolution', { ...conflict.payload, basisFields, action: 'accept' });
        const record = this.showCalculationResult(result.values, basisFields, null, conflict.payload.planId);
        this.trackPlanUse(record, 'calculate');
    },

    getCalculatedFieldNames(calculatedFields) {
        return Object.keys(calculatedFields || {}).filter((field) => {
            return calculatedFields[field];
        });
    },

    inputChange(e) {
        const id = e.currentTarget.id;
        const patch = this.getEditPatch(id);
        this.updateInputs(Object.assign(patch, {
            [id]: e.detail.value,
            [`userInputs.${id}`]: true
        }));
    },

    pickerChange(e) {
        const patch = this.getEditPatch('frameRate');
        this.updateInputs(Object.assign(patch, {
            frameRate: this.data.frameRates[e.detail.value],
            frameRateIndex: e.detail.value,
            'userInputs.frameRate': true
        }));
    },

    toggleMoreScenes() {
        this.setData({ moreScenesExpanded: !this.data.moreScenesExpanded });
    },

    toggleAdvanced() {
        this.setData({ advancedExpanded: !this.data.advancedExpanded });
    },

    applyPreset(e) {
        this.selectPreset(Number(e.currentTarget.dataset.index));
    },

    selectPreset(index) {
        const preset = this.data.presets[index];
        if (!preset) {
            return;
        }

        const providedFields = ['duration', 'finalDuration'];
        const result = this.resolveCalculation({
            duration: preset.duration,
            finalDuration: preset.finalDuration,
            frameRate: preset.frameRate,
            interval: null,
            totalFrames: null,
            providedFields
        });
        if (!result.isValid) {
            this.reportCalculationFailure(result, {
                source: 'preset',
                providedFields,
                context: {
                    sceneKey: preset.sceneKey,
                    presetIndex: index
                }
            });
            return;
        }

        this.showCalculationResult(result.values, providedFields, index);

        wx.showToast({
            title: `已生成${preset.name}`,
            icon: 'none'
        });
    },

    revealPresetResult() {
        if (typeof wx.createSelectorQuery !== 'function' || typeof wx.pageScrollTo !== 'function' ||
            typeof wx.getWindowInfo !== 'function') return;
        const result = this.data.lastResult;
        const selector = '#calculation-result';
        wx.createSelectorQuery().in(this).select(selector).boundingClientRect(rect => {
            if (this.pageHidden || this.data.lastResult !== result || !rect) return;
            const { statusBarHeight = 0, windowHeight } = wx.getWindowInfo();
            const topInset = statusBarHeight + 44;
            if (rect.top < topInset || rect.bottom > windowHeight) {
                wx.pageScrollTo({ selector, offsetTop: -topInset, duration: 200 });
            }
        }).exec();
    },

    calculate() {
        const providedFields = this.getCurrentProvidedFields();
        const parsed = this.getParsedInputs(providedFields);
        if (!parsed.isValid) {
            this.setData({
                inputHint: parsed.message,
                showResetButton: this.data.showResetButton || providedFields.length > 0,
                advancedExpanded: this.data.advancedExpanded ||
                    ['interval', 'totalFrames', 'frameRate'].includes(parsed.field)
            });
            this.track('input_validation_failed', {
                source: 'manual',
                reason: parsed.code,
                providedFields,
                field: parsed.field
            });
            return;
        }

        const result = this.resolveCalculation(parsed.values);
        if (!result.isValid) {
            this.reportCalculationFailure(result, {
                source: 'manual',
                providedFields: parsed.values.providedFields
            });
            return;
        }

        const resultRecord = this.showCalculationResult(result.values, parsed.values.providedFields);
        this.trackPlanUse(resultRecord, 'calculate');
    },

    showCalculationResult(values, providedFields, presetIndex = null, planId = createRuntimeId('plan'), snapshot = null) {
        const { duration, finalDuration, frameRate, interval, totalFrames } = values;
        const preset = this.data.presets[presetIndex];
        const sceneKey = preset?.sceneKey || (snapshot ? undefined : this.draftSceneKey);
        this.draftSceneKey = sceneKey;
        const original = snapshot ? snapshot.inputs : (preset || this.data);
        const inputValues = {};
        for (const field of providedFields) inputValues[field] = Number(original[field]);
        const calculatedFields = this.getCalculatedFields(providedFields);
        const resultRecord = {
            ...values,
            inputValues,
            calculatedFields,
            planId,
            ...(sceneKey ? { sceneKey } : {})
        };
        const riskWarnings = this.getRiskWarnings(values);
        this.visibleRiskResult = null;
        this.storeCalculationResult(resultRecord);
        this.setData({
            duration: duration.toFixed(2),
            finalDuration: finalDuration.toFixed(2),
            frameRate: Math.round(frameRate),
            frameRateIndex: this.getFrameRateIndex(frameRate),
            interval: interval.toFixed(2),
            totalFrames,
            ...(preset || snapshot ? {
                moreScenesExpanded: false,
                selectedPresetIndex: presetIndex,
                selectedPreset: preset || null,
                planBeingRecalculated: null
            } : {}),
            conflict: null,
            riskAcknowledged: false,
            lastResult: resultRecord,
            planNameDraft: null,
            inputHint: '',
            riskWarnings,
            calculatedFields,
            isCalculated: true,
            showResetButton: true
        }, () => {
            this.observeRiskPanel();
            if (preset && !snapshot) this.revealPresetResult();
        });
        this.resetUserInputs();
        this.track('calculate_success', {
            source: snapshot ? snapshot.source : (preset ? 'preset' : 'manual'),
            planId: resultRecord.planId,
            sceneKey,
            presetIndex,
            providedFields,
            calculatedFields: this.getCalculatedFieldNames(calculatedFields),
            riskWarningCount: riskWarnings.length,
            riskWarningTypes: this.getRiskWarningTypes(values)
        });
        return resultRecord;
    },

    getEditPatch(editedField) {
        if (!this.data.isCalculated) {
            return {};
        }

        const patch = {
            isCalculated: false,
            showResetButton: false,
            selectedPresetIndex: null,
            selectedPreset: null,
            lastResult: null,
            riskWarnings: [],
            calculatedFields: {
                duration: false,
                finalDuration: false,
                interval: false,
                totalFrames: false
            }
        };

        const calculatedFields = this.data.calculatedFields || {};
        const isEditingCalculatedField = !!calculatedFields[editedField];
        Object.keys(calculatedFields).forEach((field) => {
            if (calculatedFields[field] && field !== editedField) {
                patch[field] = '';
            }
        });
        if (isEditingCalculatedField) {
            const staleField = editedField === 'duration' || editedField === 'finalDuration' ?
                'interval' : 'finalDuration';
            if (staleField !== editedField) {
                patch[staleField] = '';
            }
        }

        return patch;
    },

    getCalculatedFields(providedFields) {
        const fieldMap = {
            duration: false,
            finalDuration: false,
            interval: false,
            totalFrames: false
        };
        Object.keys(fieldMap).forEach((field) => {
            fieldMap[field] = providedFields.indexOf(field) === -1;
        });
        return fieldMap;
    },

    getParsedInputs(providedFields = this.getCurrentProvidedFields()) {
        const values = {
            frameRate: Number(this.data.frameRate),
            duration: null,
            finalDuration: null,
            interval: null,
            totalFrames: null,
            providedFields
        };

        if (!Number.isFinite(values.frameRate) || values.frameRate <= 0) {
            return {
                isValid: false,
                code: 'invalid_frame_rate',
                field: 'frameRate',
                message: '请选择有效帧速率'
            };
        }

        for (const field of providedFields) {
            const { label, integer } = INPUT_RULES[field];
            const value = Number(this.data[field]);
            if (!Number.isFinite(value) || value <= 0) {
                return {
                    isValid: false,
                    code: 'invalid_value',
                    field,
                    message: Number.isFinite(value) ? `${label}必须大于0` : `请输入有效的${label}数值`
                };
            }
            if (integer && !Number.isSafeInteger(value)) {
                return {
                    isValid: false,
                    code: 'invalid_total_frames',
                    field,
                    message: Number.isInteger(value) ? '总张数超出范围，请调整' : '总张数必须是整数'
                };
            }

            values[field] = value;
        }

        const missing = this.getMissingInput(providedFields);
        if (missing) {
            return { isValid: false, ...missing };
        }

        return {
            isValid: true,
            values
        };
    },

    resolveCalculation(values) {
        const fpsTotalFrames = values.finalDuration !== null ?
            Math.round(values.finalDuration * values.frameRate) : null;
        const captureTotalFrames = values.duration !== null && values.interval !== null ?
            Math.round((values.duration * 60) / values.interval) : null;
        const outOfRange = {
            isValid: false,
            code: 'result_out_of_range',
            message: '计算结果超出范围，请调整参数'
        };
        if ([fpsTotalFrames, captureTotalFrames].some((frames) => frames !== null && !Number.isSafeInteger(frames))) {
            return outOfRange;
        }
        let totalFrames = values.totalFrames;
        const framesMatch = (left, right) => {
            return Math.abs(left - right) <= FRAME_CONSISTENCY_TOLERANCE;
        };

        if (totalFrames !== null && fpsTotalFrames !== null && !framesMatch(totalFrames, fpsTotalFrames)) {
            return {
                isValid: false,
                code: 'total_frames_final_duration_conflict',
                message: `按成片时长应为${fpsTotalFrames}张`,
                hasConflict: values.duration !== null || values.interval !== null
            };
        }
        if (totalFrames !== null && captureTotalFrames !== null && !framesMatch(totalFrames, captureTotalFrames)) {
            return {
                isValid: false,
                code: 'total_frames_capture_conflict',
                message: `按拍摄参数应为${captureTotalFrames}张`,
                hasConflict: true
            };
        }
        if (fpsTotalFrames !== null && captureTotalFrames !== null && !framesMatch(fpsTotalFrames, captureTotalFrames)) {
            const expectedFinalDuration = Number((captureTotalFrames / values.frameRate).toFixed(2));
            return {
                isValid: false,
                code: 'final_duration_capture_conflict',
                message: `按拍摄参数成片约${expectedFinalDuration}秒`,
                hasConflict: true
            };
        }

        if (totalFrames === null) {
            totalFrames = fpsTotalFrames !== null ? fpsTotalFrames : captureTotalFrames;
            if (totalFrames === 0) {
                return {
                    isValid: false,
                    code: 'zero_frame_result',
                    message: fpsTotalFrames !== null ?
                        '计算所得张数为 0，请增加成片时长' :
                        '计算所得张数为 0，请增加拍摄时长或缩短拍摄间隔'
                };
            }
        }
        if (totalFrames === null || totalFrames <= 0) {
            return {
                isValid: false,
                code: 'insufficient_total_frames',
                message: '参数不足，无法计算总张数'
            };
        }

        let duration = values.duration;
        let finalDuration = values.finalDuration;
        let interval = values.interval;

        if (finalDuration === null) {
            finalDuration = totalFrames / values.frameRate;
        }

        if (duration === null && interval !== null) {
            duration = (totalFrames * interval) / 60;
        } else if (interval === null && duration !== null) {
            interval = (duration * 60) / totalFrames;
        } else if (duration === null && interval === null) {
            return {
                isValid: false,
                code: 'missing_capture_parameter',
                message: '还需输入拍摄时长或间隔'
            };
        }

        const roundedInterval = Number(interval.toFixed(2));
        if (!Number.isFinite(roundedInterval) || roundedInterval <= 0) {
            return {
                isValid: false,
                code: 'invalid_interval_result',
                message: '拍摄间隔太短或超出范围，请调整参数'
            };
        }

        if (!Number.isFinite(duration) || !Number.isFinite(finalDuration)) {
            return outOfRange;
        }

        return {
            isValid: true,
            values: {
                duration: Number(duration.toFixed(2)),
                finalDuration: Number(finalDuration.toFixed(2)),
                frameRate: values.frameRate,
                interval: roundedInterval,
                totalFrames: Math.round(totalFrames)
            }
        };
    },

    getRiskWarningTypes(result) {
        const warningTypes = [];
        const duration = Number(result.duration);
        const interval = Number(result.interval);
        const totalFrames = Number(result.totalFrames);

        if (Number.isFinite(totalFrames) && totalFrames >= 1000) {
            warningTypes.push('high_total_frames');
        }
        if (Number.isFinite(interval) && interval <= 1) {
            warningTypes.push('short_interval');
        }
        if (Number.isFinite(duration) && duration >= 180) {
            warningTypes.push('long_duration');
        }

        return warningTypes;
    },

    getRiskWarnings(result) {
        const warningMessages = {
            high_total_frames: '总张数较高，请提前确认存储空间、电量和设备稳定性',
            short_interval: '拍摄间隔很短，请确认快门速度、写入速度和缓存能力',
            long_duration: '拍摄时长较长，建议使用三脚架、外接供电并锁定构图'
        };

        return this.getRiskWarningTypes(result).map((type) => {
            return warningMessages[type];
        }).filter((message) => {
            return !!message;
        });
    },

    stopRiskObserver() {
        if (this.riskObserver) this.riskObserver.disconnect();
        this.riskObserver = null;
    },

    observeRiskPanel() {
        this.stopRiskObserver();
        const result = this.data.lastResult;
        if (this.pageHidden || !result || !this.data.riskWarnings.length || this.data.riskAcknowledged ||
            this.visibleRiskResult === result || typeof this.createIntersectionObserver !== 'function') return;
        const observer = this.createIntersectionObserver();
        this.riskObserver = observer;
        observer.relativeToViewport().observe('.risk-panel', (entry) => {
            if (observer === this.riskObserver && entry.intersectionRatio > 0 && this.data.lastResult === result) {
                this.recordRiskDisplay(result);
            }
        });
    },

    recordRiskDisplay(result) {
        this.stopRiskObserver();
        if (this.visibleRiskResult === result) return;
        this.visibleRiskResult = result;
        this.track('risk_warning_display', { planId: result.planId, riskWarningTypes: this.getRiskWarningTypes(result) });
    },

    acknowledgeRisks() {
        const result = this.data.lastResult;
        if (!result || !this.data.riskWarnings.length || this.data.riskAcknowledged) return;
        this.recordRiskDisplay(result);
        this.setData({ riskAcknowledged: true });
        this.track('risk_warning_handle', { planId: result.planId, riskWarningTypes: this.getRiskWarningTypes(result), action: 'acknowledge' });
    },

    storeCalculationResult(result) {
        // 首次读取失败时先保留本次结果，读到旧记录后再合并写入。
        const storedHistory = this.historyRead ? [] : this.readCalculationHistory();
        const history = [result, ...this.data.history, ...(storedHistory || [])].slice(0, 10);
        if (this.historyRead) this.writeCalculationHistory(history);
        this.setData({
            history,
            historyIsEmpty: history.length === 0
        });
    },

    readCalculationHistory() {
        try {
            const stored = wx.getStorageSync('calculationHistory');
            this.historyRead = true;
            if (!Array.isArray(stored)) return [];
            return stored.filter((item) => item && typeof item === 'object').map((item) =>
                isRuntimeId(item.planId, 'plan') ? item : { ...item, planId: createRuntimeId('plan') }
            );
        } catch (e) {
            log.error(e);
            return null;
        }
    },

    writeCalculationHistory(history) {
        try {
            wx.setStorageSync('calculationHistory', history);
        } catch (e) {
            log.error(e);
        }
    },

    resetUserInputs() {
        this.setData({
            userInputs: {
                duration: false,
                finalDuration: false,
                interval: false,
                totalFrames: false,
                frameRate: false,
            }
        });
    },

    reset() {
        this.draftSceneKey = undefined;
        this.stopRiskObserver();
        this.setData({
            conflict: null,
            advancedExpanded: false,
            inputHint: EMPTY_INPUT_HINT,
            duration: '',
            finalDuration: '',
            frameRate: 25,
            interval: '',
            totalFrames: '',
            selectedPresetIndex: null,
            selectedPreset: null,
            lastResult: null,
            planNameDraft: null,
            planBeingRecalculated: null,
            riskWarnings: [],
            calculatedFields: {
                duration: false,
                finalDuration: false,
                interval: false,
                totalFrames: false
            },
            userInputs: {
                duration: false,
                finalDuration: false,
                interval: false,
                totalFrames: false,
                frameRate: false,
            },
            frameRateIndex: 1, // 重置帧速率索引
            isCalculated: false, // 重置状态
            showResetButton: false // 隐藏重置按钮
        });
    },
    clearcache() {
        if (!this.data.history || this.data.history.length === 0) {
            wx.showToast({
                title: '暂无历史记录',
                icon: 'none'
            });
            return;
        }
        wx.showModal({
            title: '清空历史记录',
            content: '确认清空最近10条计算历史？',
            confirmText: '清空',
            success: (res) => {
                if (!res.confirm) {
                    return;
                }
                const historyCount = this.data.history.length;
                try {
                    wx.removeStorageSync('calculationHistory')
                } catch (e) {
                    log.error(e)
                }
                this.setData({
                    history: [],
                    historyIsEmpty: true
                });
                this.track('history_clear', {
                    historyCount
                });
                log.info("[ClearCache]")
            }
        });
    },

    loadHistory(e) {
        const index = e.currentTarget.dataset.index;
        const history = Array.isArray(this.data.history) ? this.data.history : [];
        const item = history[index];
        if (!item) {
            return;
        }

        this.showStoredResult(item, -1);
        this.track('history_load', { index, planId: item.planId, sceneKey: item.sceneKey });
        wx.showToast({
            title: '已回填历史记录',
            icon: 'none'
        });
    },

    showStoredResult(item, presetIndex) {
        this.draftSceneKey = item.sceneKey;
        this.visibleRiskResult = null;
        this.setData({
            duration: Number(item.duration).toFixed(2),
            finalDuration: Number(item.finalDuration).toFixed(2),
            frameRate: Number(item.frameRate),
            frameRateIndex: this.getFrameRateIndex(Number(item.frameRate)),
            interval: Number(item.interval).toFixed(2),
            totalFrames: Math.round(Number(item.totalFrames)),
            selectedPresetIndex: presetIndex < 0 ? null : presetIndex,
            selectedPreset: this.data.presets[presetIndex] || null,
            conflict: null,
            riskAcknowledged: false,
            lastResult: item,
            planNameDraft: null,
            planBeingRecalculated: null,
            inputHint: '',
            riskWarnings: this.getRiskWarnings(item),
            calculatedFields: item.calculatedFields || this.getDefaultHistoryCalculatedFields(),
            isCalculated: true,
            showResetButton: true
        }, () => this.observeRiskPanel());
        this.resetUserInputs();
    },

    getFrameRateIndex(frameRate) {
        const index = this.data.frameRates.indexOf(frameRate);
        return index === -1 ? this.data.frameRateIndex : index;
    },

    toggleHistory() {
        const nextExpanded = !this.data.historyExpanded;
        const history = Array.isArray(this.data.history) ? this.data.history : [];
        this.setData({
            historyExpanded: nextExpanded,
            historyIsEmpty: history.length === 0
        });
        this.track(nextExpanded ? 'history_expand' : 'history_collapse', {
            historyCount: history.length
        });
    },

    getDefaultHistoryCalculatedFields() {
        return {
            duration: false,
            finalDuration: false,
            interval: true,
            totalFrames: true
        };
    },

    trackPlanUse(result, action) {
        const { planId, sceneKey } = result;
        this.track('plan_effective_use', { planId, sceneKey, action });
    },

    usePlan() {
        const result = this.data.lastResult;
        if (!result) return;
        this.trackPlanUse(result, 'use_plan');
        wx.showToast({ title: '已使用方案', icon: 'success' });
    },

    openPlanName() {
        if (this.data.lastResult && this.data.planNameDraft === null) this.setData({ planNameDraft: '' });
    },

    editPlanName(e) {
        if (this.data.planNameDraft !== null) this.setData({ planNameDraft: e.detail.value });
    },

    cancelPlanSave() {
        this.setData({ planNameDraft: null });
    },

    saveCurrentPlan() {
        const { lastResult, planNameDraft } = this.data;
        if (!lastResult || planNameDraft === null) return;
        const name = normalizeName(planNameDraft);
        if (!name) {
            wx.showToast({ title: '请输入 1–40 字的计划名称', icon: 'none' });
            return;
        }
        try {
            if (!saveLocalPlan(name, lastResult)) {
                wx.showToast({ title: '方案无法保存，请重新计算', icon: 'none' });
                return;
            }
        } catch {
            wx.showToast({ title: '保存失败，请重试', icon: 'none' });
            return;
        }
        this.cancelPlanSave();
        this.loadRecentPlans();
        this.trackPlanUse(lastResult, 'save_plan');
        wx.showToast({ title: '已保存，可在清单查看', icon: 'none' });
    },

    loadRecentPlans() {
        try {
            const recentPlans = readLocalPlans().slice(0, RECENT_PLAN_LIMIT).map(({ id, name, date, snapshot }) => ({
                id, name, date, interval: snapshot.interval, totalFrames: snapshot.totalFrames
            }));
            this.setData({ recentPlans, recentPlansUnavailable: false });
        } catch {
            this.setData({ recentPlans: [], recentPlansUnavailable: true });
        }
    },

    copyRecentPlan(e) {
        let snapshot;
        try {
            snapshot = copyLocalPlan(e.currentTarget.dataset.planId);
        } catch {
            wx.showToast({ title: '复制失败，请重试', icon: 'none' });
            return;
        }
        this.loadRecentPlans();
        if (!snapshot) {
            wx.showToast({ title: '此计划已删除', icon: 'none' });
            return;
        }
        this.trackPlanUse(snapshot, 'reuse_plan');
        wx.showToast({ title: '已复制重拍计划', icon: 'none' });
    },

    recalculateRecentPlan(e) {
        let plan;
        try {
            plan = readLocalPlans().find(plan => plan.id === e.currentTarget.dataset.planId);
        } catch {
            this.loadRecentPlans();
            wx.showToast({ title: '读取计划失败，请重试', icon: 'none' });
            return;
        }
        if (!plan) {
            this.loadRecentPlans();
            wx.showToast({ title: '此计划已删除', icon: 'none' });
            return;
        }
        const { snapshot } = plan;
        const calculatedFields = snapshot.calculatedFields || this.getDefaultHistoryCalculatedFields();
        const inputs = {};
        for (const field of Object.keys(INPUT_RULES)) {
            if (!calculatedFields[field]) inputs[field] = String(snapshot.inputValues?.[field] ?? snapshot[field]);
        }
        const presetIndex = this.data.presets.findIndex(preset => preset.sceneKey === snapshot.sceneKey);
        this.reset();
        this.draftSceneKey = snapshot.sceneKey;
        this.setData({
            ...inputs,
            frameRate: snapshot.frameRate,
            frameRateIndex: this.getFrameRateIndex(snapshot.frameRate),
            selectedPresetIndex: presetIndex < 0 ? null : presetIndex,
            selectedPreset: this.data.presets[presetIndex] || null,
            advancedExpanded: 'interval' in inputs || 'totalFrames' in inputs,
            inputHint: '',
            showResetButton: true,
            planBeingRecalculated: { id: plan.id, name: plan.name }
        }, () => {
            if (typeof wx.pageScrollTo === 'function') wx.pageScrollTo({ scrollTop: 0, duration: 200 });
        });
    },

    leavePlanRecalculation() {
        this.setData({ planBeingRecalculated: null });
    },

    saveRecalculatedPlan() {
        const { lastResult, planBeingRecalculated, conflict } = this.data;
        if (!planBeingRecalculated || !lastResult || conflict) return;
        try {
            if (!updateLocalPlanResult(planBeingRecalculated.id, lastResult)) {
                this.leavePlanRecalculation();
                this.loadRecentPlans();
                wx.showToast({ title: '此计划已删除', icon: 'none' });
                return;
            }
        } catch {
            wx.showToast({ title: '保存失败，请重试', icon: 'none' });
            return;
        }
        this.leavePlanRecalculation();
        this.loadRecentPlans();
        this.trackPlanUse(lastResult, 'save_plan');
        wx.showToast({ title: '已更新拍摄计划', icon: 'none' });
    },

    restoreLocalPlan() {
        const app = typeof getApp === 'function' && getApp();
        const snapshot = app?.pendingLocalPlan;
        if (!snapshot) return;
        app.pendingLocalPlan = null;
        const presetIndex = this.data.presets.findIndex(preset => preset.sceneKey === snapshot.sceneKey);
        this.showStoredResult(snapshot, presetIndex);
        this.revealPresetResult();
        this.trackPlanUse(snapshot, 'reuse_plan');
        wx.showToast({ title: '已载入拍摄计划', icon: 'none' });
    },

    copyResult(e) {
        const index = e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.index : undefined;
        const history = Array.isArray(this.data.history) ? this.data.history : [];
        const result = index !== undefined ? history[index] : this.data.lastResult;
        if (!result) {
            wx.showToast({
                title: '暂无可复制结果',
                icon: 'none'
            });
            return;
        }

        wx.setClipboardData({
            data: this.formatResult(result),
            success: () => {
                this.track('copy_result', {
                    source: index !== undefined ? 'history' : 'current',
                    planId: result.planId,
                    sceneKey: result.sceneKey,
                    hasRiskWarnings: this.getRiskWarningTypes(result).length > 0
                });
                this.trackPlanUse(result, 'copy_result');
                wx.showToast({
                    title: '已复制结果',
                    icon: 'success'
                });
            },
            fail: () => wx.showToast({ title: '复制失败，请重试', icon: 'none' })
        });
    },

    formatResult(result) {
        return `延时摄影方案：拍摄时长 ${result.duration} 分钟，成片时长 ${result.finalDuration} 秒，帧速率 ${result.frameRate} fps，拍摄间隔 ${result.interval} 秒，总张数 ${result.totalFrames} 张。`;
    },

    getSharePosterModel(result) {
        const preset = this.data.presets.find(item => item.sceneKey === result.sceneKey);
        return {
            title: '延时摄影拍摄方案',
            scene: preset ? preset.name : '手动方案',
            rows: [{
                    label: '拍摄时长',
                    value: `${result.duration} 分钟`
                },
                {
                    label: '成片时长',
                    value: `${result.finalDuration} 秒`
                },
                {
                    label: '帧速率',
                    value: `${result.frameRate} fps`
                },
                {
                    label: '拍摄间隔',
                    value: `${result.interval} 秒`
                },
                {
                    label: '总张数',
                    value: `${result.totalFrames} 张`
                }
            ],
            reminder: this.getRiskWarnings(result)[0] || '拍摄前请确认电量、存储空间和设备稳定性'
        };
    },

    openShareImageActions() {
        const result = this.data.lastResult;
        if (!result || this.data.shareImageGenerating) {
            return Promise.resolve();
        }
        this.setData({
            shareImageGenerating: true
        });
        return this.generateShareImage(result).then((filePath) => {
            this.setData({
                shareImageGenerating: false
            });
            this.track('share_image_generated', {
                hasRiskWarnings: this.getRiskWarningTypes(result).length > 0
            });
            this.showShareImageActions(filePath);
            return filePath;
        }).catch(() => {
            this.setData({
                shareImageGenerating: false
            });
            this.track('share_image_failed', {
                stage: 'generate'
            });
            wx.showToast({
                title: '海报生成失败，请重试',
                icon: 'none'
            });
        });
    },

    showShareImageActions(filePath) {
        wx.showActionSheet({
            itemList: ['分享给好友', '保存到相册', '预览图片'],
            success: (res) => {
                if (res.tapIndex === 0) {
                    this.shareGeneratedImage(filePath);
                } else if (res.tapIndex === 1) {
                    this.saveGeneratedImage(filePath);
                } else if (res.tapIndex === 2) {
                    this.previewGeneratedImage(filePath);
                }
            }
        });
    },

    shareGeneratedImage(filePath) {
        if (typeof wx.showShareImageMenu !== 'function') {
            this.previewGeneratedImage(filePath);
            wx.showToast({
                title: '请长按图片分享',
                icon: 'none'
            });
            return;
        }
        wx.showShareImageMenu({
            path: filePath,
            success: () => {
                this.track('share_image_action', {
                    action: 'share',
                    result: 'success'
                });
            },
            fail: (error) => {
                if (!this.isUserCancelled(error)) {
                    this.track('share_image_action', {
                        action: 'share',
                        result: 'failed'
                    });
                    this.previewGeneratedImage(filePath);
                    wx.showToast({
                        title: '请长按图片分享',
                        icon: 'none'
                    });
                }
            }
        });
    },

    saveGeneratedImage(filePath) {
        if (typeof wx.saveImageToPhotosAlbum !== 'function') {
            this.previewGeneratedImage(filePath);
            wx.showToast({ title: '请长按图片保存', icon: 'none' });
            return;
        }
        wx.saveImageToPhotosAlbum({
            filePath,
            success: () => {
                this.track('share_image_action', {
                    action: 'save',
                    result: 'success'
                });
                wx.showToast({
                    title: '已保存到相册',
                    icon: 'success'
                });
            },
            fail: (error) => {
                if (this.isUserCancelled(error)) {
                    return;
                }
                this.track('share_image_action', {
                    action: 'save',
                    result: 'failed'
                });
                if (error && /auth|authorize|permission|deny/i.test(error.errMsg || '')) {
                    this.showAlbumPermissionGuide();
                    return;
                }
                this.previewGeneratedImage(filePath);
                wx.showToast({
                    title: '请长按图片保存',
                    icon: 'none'
                });
            }
        });
    },

    previewGeneratedImage(filePath) {
        this.track('share_image_action', {
            action: 'preview'
        });
        wx.previewImage({
            current: filePath,
            urls: [filePath]
        });
    },

    showAlbumPermissionGuide() {
        wx.showModal({
            title: '需要相册权限',
            content: '请在设置中允许保存图片到相册。',
            confirmText: '去设置',
            success: (res) => {
                if (res.confirm && typeof wx.openSetting === 'function') {
                    wx.openSetting();
                }
            }
        });
    },

    isUserCancelled(error) {
        return !!(error && /cancel/i.test(error.errMsg || error.message || ''));
    },

    getShareCanvasNode() {
        return new Promise((resolve, reject) => {
            if (typeof wx.createSelectorQuery !== 'function') {
                reject(new Error('Canvas API unavailable'));
                return;
            }
            wx.createSelectorQuery().in(this).select('#shareCanvas').fields({
                node: true,
                size: true
            }).exec((result) => {
                const canvasInfo = Array.isArray(result) ? result[0] : null;
                if (!canvasInfo || !canvasInfo.node) {
                    reject(new Error('Share canvas unavailable'));
                    return;
                }
                resolve(canvasInfo);
            });
        });
    },

    loadCanvasImage(canvas, src) {
        return new Promise((resolve, reject) => {
            const image = canvas.createImage();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error(`Image load failed: ${src}`));
            image.src = src;
        });
    },

    drawRoundedRect(context, x, y, width, height, radius, fillStyle) {
        const right = x + width;
        const bottom = y + height;
        context.beginPath();
        context.moveTo(x + radius, y);
        context.lineTo(right - radius, y);
        context.quadraticCurveTo(right, y, right, y + radius);
        context.lineTo(right, bottom - radius);
        context.quadraticCurveTo(right, bottom, right - radius, bottom);
        context.lineTo(x + radius, bottom);
        context.quadraticCurveTo(x, bottom, x, bottom - radius);
        context.lineTo(x, y + radius);
        context.quadraticCurveTo(x, y, x + radius, y);
        context.closePath();
        context.fillStyle = fillStyle;
        context.fill();
    },

    renderSharePoster(canvasInfo, qrCodeImage, result) {
        const width = 375;
        const height = 500;
        const pixelRatio = 2;
        const canvas = canvasInfo.node;
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('2D canvas context unavailable');
        }
        canvas.width = width * pixelRatio;
        canvas.height = height * pixelRatio;
        context.scale(pixelRatio, pixelRatio);

        const poster = this.getSharePosterModel(result);
        context.fillStyle = '#222222';
        context.fillRect(0, 0, width, height);
        context.fillStyle = '#ffffff';
        context.font = '600 24px sans-serif';
        context.fillText(poster.title, 20, 42);
        context.fillStyle = '#999999';
        context.font = '13px sans-serif';
        context.fillText(`拍摄场景：${poster.scene}`, 20, 64);

        this.drawRoundedRect(context, 20, 84, 335, 224, 8, '#2d2d2d');
        poster.rows.forEach((row, index) => {
            const y = 118 + index * 38;
            context.fillStyle = '#aaaaaa';
            context.font = '14px sans-serif';
            context.textAlign = 'left';
            context.fillText(row.label, 40, y);
            context.fillStyle = '#ffffff';
            context.font = '600 16px sans-serif';
            context.textAlign = 'right';
            context.fillText(row.value, 335, y);
            if (index < poster.rows.length - 1) {
                context.strokeStyle = '#3a3a3a';
                context.beginPath();
                context.moveTo(40, y + 14);
                context.lineTo(335, y + 14);
                context.stroke();
            }
        });

        context.textAlign = 'left';
        context.fillStyle = '#cccccc';
        context.font = '12px sans-serif';
        context.fillText(`拍摄提醒：${poster.reminder}`.slice(0, 29), 24, 331);

        this.drawRoundedRect(context, 20, 350, 335, 126, 8, '#ffffff');
        context.drawImage(qrCodeImage, 34, 363, 100, 100);
        context.fillStyle = '#333333';
        context.font = '600 17px sans-serif';
        context.fillText('通用码 · 扫码打开计算器', 152, 399);
        context.fillStyle = '#777777';
        context.font = '13px sans-serif';
        context.fillText('按图中参数填写即可重算', 152, 424);
        context.fillStyle = '#999999';
        context.font = '11px sans-serif';
        context.fillText(`延时摄影计算器 · v${APP_VERSION}`, 152, 450);

        return {
            canvas,
            width,
            height,
            pixelRatio
        };
    },

    exportSharePoster(rendered) {
        return new Promise((resolve, reject) => {
            wx.canvasToTempFilePath({
                canvas: rendered.canvas,
                x: 0,
                y: 0,
                width: rendered.canvas.width,
                height: rendered.canvas.height,
                destWidth: rendered.width * rendered.pixelRatio,
                destHeight: rendered.height * rendered.pixelRatio,
                fileType: 'png',
                quality: 1,
                success: (res) => resolve(res.tempFilePath),
                fail: (error) => reject(new Error(error.errMsg || 'Canvas export failed'))
            });
        });
    },

    generateShareImage(result) {
        let canvasInfo;
        return this.getShareCanvasNode().then((info) => {
            canvasInfo = info;
            return this.loadCanvasImage(info.node, '/images/qr_code.jpg');
        }).then((qrCodeImage) => {
            return this.renderSharePoster(canvasInfo, qrCodeImage, result);
        }).then((rendered) => {
            return this.exportSharePoster(rendered);
        });
    },

    exportSelfTestPath() {
        if (!this.data.developerTools) return;
        const path = createSharePath(this.data.lastResult, this.resolveCalculation);
        this.setData({ selfTestPath: path || '' });
        if (!path) wx.showToast({ title: '此结果无法用两个独立参数还原，请重新计算', icon: 'none' });
    },

    editSelfTestPath(e) {
        this.setData({ selfTestPath: e.detail.value });
    },

    importSelfTestPath() {
        if (!this.data.developerTools) return;
        this.restoreSharePlan(parseSharePath(this.data.selfTestPath), 'self_test');
    },

    onShareAppMessage() {
        const result = this.data.lastResult;
        const shareBatch = createRuntimeId('share');
        const path = createSharePath(result, this.resolveCalculation, shareBatch);
        if (!path) {
            if (result) wx.showToast({ title: '此结果无法还原，将分享计算器首页', icon: 'none' });
            return { title: '延时摄影计算器', path: '/pages/index/index' };
        }
        this.track('share_intent', { planId: result.planId, sceneKey: result.sceneKey, shareBatch });
        return { title: `每隔 ${result.interval} 秒拍一张，共 ${result.totalFrames} 张`, path };
    },

    restoreSharePlan(snapshot, source) {
        const result = snapshot && this.resolveCalculation(snapshot.inputs);
        if (!result || !result.isValid) {
            wx.showToast({ title: '方案路径无效，可继续手动计算', icon: 'none' });
            return;
        }
        const index = this.data.presets.findIndex(preset => preset.sceneKey === snapshot.sceneKey);
        const record = this.showCalculationResult(result.values, snapshot.providedFields, index < 0 ? null : index,
            createRuntimeId('plan'), { ...snapshot, source });
        if (source === 'share') {
            this.track('shared_plan_open', { planId: record.planId, sceneKey: record.sceneKey, shareBatch: snapshot.shareBatch });
        }
        wx.showToast({ title: '方案已导入', icon: 'none' });
    },

    onLoad(query = {}) {
        const history = this.readCalculationHistory() || [];
        if (this.historyRead) this.writeCalculationHistory(history);
        this.setData({
            developerTools: getEnvironment() === 'develop',
            frameRate: this.data.frameRates[1], // 默认设置为25fps
            history,
            historyIsEmpty: history.length === 0
        });
        const app = typeof getApp === 'function' && getApp();
        if (!app?.hasResumed && hasShareQuery(query)) {
            this.restoreSharePlan(parseShareQuery(query), 'share');
        }
    },

    showPendingShare() {
        const app = typeof getApp === 'function' && getApp();
        const pending = app?.pendingShare;
        if (!pending) {
            if (this.data.pendingShare) this.setData({ pendingShare: null });
            return;
        }
        const snapshot = pending.snapshot;
        const result = snapshot && this.resolveCalculation(snapshot.inputs);
        if (!result?.isValid) {
            app.pendingShare = null;
            this.setData({ pendingShare: null });
            wx.showToast({ title: '方案路径无效，可继续手动计算', icon: 'none' });
            return;
        }
        this.setData({ pendingShare: { entryId: pending.entryId, interval: result.values.interval.toFixed(2),
            totalFrames: result.values.totalFrames } });
    },

    chooseSharedPlan(e) {
        const app = getApp();
        const pending = app.pendingShare;
        const { entryId, action } = e.currentTarget.dataset;
        if (!pending || pending.entryId !== entryId) return;
        app.pendingShare = null;
        this.setData({ pendingShare: null });
        if (action === 'accept') this.restoreSharePlan(pending.snapshot, 'share');
    },

    showCampaignScene() {
        const app = typeof getApp === 'function' && getApp();
        const sceneKey = app?.pendingCampaignScene;
        if (!sceneKey) return;
        app.pendingCampaignScene = undefined;
        const index = this.data.presets.findIndex(preset => preset.sceneKey === sceneKey);
        if (index < 0) return;

        const { entryId, reason } = app.globalData.entry;
        if (reason === 'cold_start') {
            this.selectPreset(index);
            return;
        }

        wx.showModal({
            title: `载入${this.data.presets[index].name}方案？`,
            content: '载入后将替换当前表单。',
            confirmText: '载入',
            cancelText: '保留编辑',
            success: ({ confirm }) => {
                if (confirm && !this.pageHidden && app.globalData.entry.entryId === entryId) {
                    this.selectPreset(index);
                }
            }
        });
    },

    onShow() {
        this.pageHidden = false;
        this.loadRecentPlans();
        this.showPendingShare();
        this.track('page_view');
        this.showCampaignScene();
        this.restoreLocalPlan();
        this.observeRiskPanel();
    },

    onHide() {
        this.pageHidden = true;
        this.stopRiskObserver();
    },

    onUnload() {
        this.onHide();
    }
});
