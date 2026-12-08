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
    console.log(JSON.stringify({
        path: `/${CALCULATOR_PATH}?${query}`,
        page: CALCULATOR_PATH,
        query,
        checklist: [
            '登记投放位置、素材或活动、试验起止日期及预计投入。',
            '用微信开发者工具自定义编译，分别填写 page 和 query，核对是否载入登记场景。',
            '在体验版用同一测试账号先后打开两条入口，核对 entry_open 的 currentSource、firstSource 和 sceneKey。',
            '点击使用方案，核对 plan_effective_use 的 entryId 与本次 entry_open 一致。记录实际工时、费用和核验结果。'
        ]
    }, null, 2));
} else {
    console.error('请选择已登记的渠道、活动和场景。');
    console.error('用法：node scripts/growth-channel-entry.cjs --list');
    console.error('      node scripts/growth-channel-entry.cjs <channel> <campaign> <sceneKey>');
    process.exitCode = 1;
}
