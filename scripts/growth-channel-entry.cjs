const { CHANNEL_CAMPAIGNS, getCampaignScene } = require('../utils/attribution');
const { CALCULATOR_PATH } = require('../utils/entry');

const args = process.argv.slice(2);
const [channel, campaign, sceneKey] = args;
if (args.length === 1 && channel === '--list') {
    const entries = [];
    for (const [channel, campaigns] of CHANNEL_CAMPAIGNS) {
        for (const [campaign, sceneKey] of campaigns) {
            entries.push({ channel, campaign, sceneKey });
        }
    }
    console.log(JSON.stringify(entries, null, 2));
} else if (args.length === 3 && getCampaignScene({ channel, campaign, sceneKey })) {
    const query = new URLSearchParams({ channel, campaign, sceneKey }).toString();
    const entry = {
        path: `/${CALCULATOR_PATH}?${query}`,
        page: CALCULATOR_PATH,
        query,
        checklist: [
            '登记投放位置、素材或活动、试验起止日期及预计投入。',
            '用微信开发者工具自定义编译，分别填写 page 和 query，核对是否载入登记场景。',
            '在体验版用同一测试账号先后打开两条入口，核对 entry_open 的 currentSource、firstSource 和 sceneKey。',
            '从「•••」点「使用方案」，核对 plan_effective_use 的 entryId 与本次 entry_open 一致。记录实际工时、费用和核验结果。'
        ]
    };
    if (channel === 'photo_club' && sceneKey === 'sunset') {
        entry.activityTemplate = {
            campaign,
            invitation: '【社团名】日落延时摄影｜【日期及时间】在【集合点】集合。请带好支架，扫码试算 90 分钟拍摄、15 秒成片的日落方案。可按现场时间修改后重新计算。',
            costRow: {
                week_start: 'YYYY-MM-DD', channel, campaign,
                material_minutes: null, activity_minutes: null, direct_cost_fen: null
            }
        };
        entry.checklist.push(
            '每场使用独立的 campaign 和配套的码。用微信后台核对带完整参数的路径，扫码确认载入日落、14.40 秒、375 张后再使用邀请文案。',
            '按周报起始日填写 costRow 的 week_start，工时填分钟，直接费用填人民币分。未知留 null，零投入填 0。'
        );
    }
    console.log(JSON.stringify(entry, null, 2));
} else {
    console.error('请选择已登记的渠道、活动和场景。');
    console.error('用法：node scripts/growth-channel-entry.cjs --list');
    console.error('      node scripts/growth-channel-entry.cjs <channel> <campaign> <sceneKey>');
    process.exitCode = 1;
}
