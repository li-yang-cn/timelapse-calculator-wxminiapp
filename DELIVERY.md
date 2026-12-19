# 30 天增长功能交付

[增长 HLD](HLD.md) 是设计依据。每天完成下表一个可运行、可独立验收的功能切片。2026-11-22 先交付 D01，D02 起每天北京时间 09:00 运行，计划到 2026-12-21。出现未通过或阻塞时保留原任务和验证结果，下次优先重试，进度以实际通过的交付为准。

- 启动后从 GitHub 最新的 `main` 取代码，优先验证「反馈」中的未解决问题，再做第一项未完成的任务。问题导致当天无法按计划交付时，修复和回归通过后可单独提交，原任务保持待完成。
- 每项需从正常入口可用，有自动测试或可重复验证；已有路径跑 `npm test`，再跑该项验收。记录可拉取的提交、变更、命令和微信开发者工具或真机操作。真机、后台对账或运营结果按实际状态记录。
- 自动测试失败时保留日志，修复并重试。只有通过的完整功能或问题修复进入 `main`。远端出现新提交时不强推，基于最新代码重试。
- 30 天交付工程能力和可验证的渠道实验流程。累计用户、回访和日活用上线后的数据按 HLD 验收。真机、微信账号后台、对外渠道活动按实际可用条件推进。

## 每日交付

| 状态 | 日次 | 完整功能 | 当天验收 |
| --- | --- | --- | --- |
| [x] | D01 | 平台增长基线命令，从本地日快照输出累计、日活、新增及目标状态 | 真实 28 天基线对账；缺日标记不完整，真实 0 计入 |
| [x] | D02 | App 冷热启动归一化入口、会话与前台去重 | 冷启一次、同会话切页、热启新入口、长时间返回测试 |
| [x] | D03 | 全站统一版本化事件及紧凑序列化，接入清单和说明页访问 | 模拟各页切换，检查事件 ID、载荷边界和旧版兼容 |
| [x] | D04 | 渠道入口与首次／本次来源，含未知来源和保存失败回退 | 两条渠道路径、自然回访、热启和坏参数测试 |
| [x] | D05 | 监控用的事件导入与数据质量 CLI，兼容旧仓库日志与新版事件 | 重导保持幂等；输出缺日、坏行和事件版本覆盖 |
| [x] | D06 | 监控端受保护的日志身份摘要及覆盖率报告 | 用模拟身份验证跨日一致、账号区分、缺失降级；真机验证另记 |
| [x] | D07 | 新手首屏场景卡片，带名称、拍摄条件与参考参数 | 日落、云流动、星空和其他现存场景可选择并计算 |
| [x] | D08 | 手动入门引导，按拍摄和成片时长给出可执行结果 | 新手走通两项输入；高级输入、历史回填仍可用 |
| [x] | D09 | 按可解参数组合给缺项提示，同时区分校验与求解异常 | 组合、空值、零值、输入错误后恢复测试 |
| [x] | D10 | 结果卡直显间隔和总张数，主动使用事件连接同一方案 | 精度、预设自动展示与主动使用的区别可验证 |
| [x] | D11 | 风险展示与处理，以及冲突依据选择和重算 | 先后数值、取消保留输入、两个可行依据的回归 |
| [x] | D12 | 版本化分享方案参数契约及开发者自测导入入口 | 合法快照回环；非法、过长、未知版本安全回退 |
| [x] | D13 | 原生好友分享可携带方案，独立验证接收恢复 | 模拟分享路径端到端并提供双设备复测步骤 |
| [x] | D14 | 热启动接收方案，保留当前编辑直至用户选择 | 重复进入、接受与拒绝、失效和弱网回归 |
| [x] | D15 | 海报升级，明确场景、拍摄参数及通用码入口 | 日落海报、生成失败、分享保存降级验证 |
| [x] | D16 | 分享入口到接收者有效使用的分析报表 | 批次归因、7 日成熟窗口、自打开和重复去重 |
| [x] | D17 | 运营渠道登记及场景入口生成器，产出可试运行链接与试验清单 | 两个渠道进入同一场景后可区分；生成器范围校验 |
| [x] | D18 | 把当前方案保存为本地命名计划，并从清单页恢复 | 保存、重启恢复、再次使用及存储失败重试 |
| [x] | D19 | 单清单数据迁移为计划，保留历史与自定义事项 | 旧数据、损坏存储、重复启动、部分写入失败 |
| [x] | D20 | 多计划列表、名称日期编辑和删除确认 | 两份计划互不覆盖；编辑后重启和删除指定计划 |
| [x] | D21 | 手机／相机设备清单模板和可编辑检查项 | 模板创建、增删事项、勾选状态与计划隔离 |
| [x] | D22 | 首页近期计划、复制重拍与重新计算 | 日落计划复制后独立修改、原计划保留 |
| [x] | D23 | 有效 DAU、首次有效使用及 7/28 日回访报告 | 成熟 cohort、跨日去重、覆盖不足降级 |
| [x] | D24 | 计划复用和渠道投入周报，输出人数、分母、未知比例与成本 | 复用跨日去重，费用缺失可识别，样本可追溯 |
| [x] | D25 | 日落、云流动和星空场景教程落地入口 | 三类入口参数恢复、失效回退，教程可直接进入对应场景 |
| [x] | D26 | 复制场景合作活动模板与带渠道归因的活动入口 | 两次重复活动可独立归因，附微信后台／扫码核验步骤 |
| [x] | D27 | 小程序内轻量使用反馈入口，可主动复制含场景和版本的反馈 | 用户确认复制、取消及输入上限，反馈内容不进入行为日志 |
| [ ] | D28 | 拍摄计划里的存储估算需求试验入口，记录意愿与原因分类 | 可参与或跳过、重复参与去重、结果可按设备类型汇总 |
| [ ] | D29 | 增长功能兼容与降级入口，提供运营发布前自测命令 | 模拟旧版本、弱网、坏本地数据以及不可用的分享入口 |
| [ ] | D30 | 端到端发布验收命令与总报告，覆盖使用、分享、计划和平台目标 | 从干净检出运行整套检查，给出体验版和双真机检查项、后续需求证据及未验证项 |

D05、D06、D16、D23、D24 使用本仓库可测试的监控工具读取外部快照或导出，线上监控可在获得对应工作目录权限后调用。没有成熟回访数据或真机记录时，报告显示待验证。动态方案码、提醒及天气等按 HLD 的验证门槛决定投入时机。

## 反馈

你可以直接在这个聊天发报错，带上提交号、机型或开发者工具版本、操作步骤和报错文本。收到后优先复现修复。需要自动任务接续时，将可公开复现的信息加入这里再推送，下一次从远端读取。涉及个人信息的日志先脱敏。

- 暂无待验证反馈。

## 交付记录

- 2026-11-22 · D01。已交付平台增长基线命令。运行 `node scripts/growth-baseline.cjs /root/miniapp-minitor/data/wechat 2026-11-21`，输出累计 1,897、28 天用户日 57、新增 47、日活为零 15 天、平均 DAU 2.04。运行 `npm test` 验证真实 0 和缺日边界。微信后台同日累计口径对账待做。
- 2026-11-23 · D02。App 统一归一化入口并管理会话。冷启只记一次 `entry_open`，短时普通返回沿用会话，新的外部入口或后台满 30 分钟返回生成新会话。计算器事件关联 App 的 `sessionId`、`entryId` 和计算器的 `pageInstanceId`。连续两次前台收到相同的外部入口参数时，按同一次入口处理。
  - 自动验收通过。运行 `npm test` 和 `node --test test/app-entry.test.js`。D02 覆盖冷启及首次前台去重、切页、不同参数的外部入口、已加载计算器随热启更新会话，以及后台 30 分钟边界。
  - 微信开发者工具手工复测待做。普通编译后在 AppService 控制台过滤 `[EVENT]`，确认只有一条 `cold_start` 的 `entry_open`。依次切到清单、使用说明、计算器，再点击日落预设，确认没有新增 `entry_open`，`calculate_success` 沿用原 `sessionId`。
  - 在同一控制台模拟热启，执行 `getApp().onHide()`，再执行 `getApp().onShow({ path: 'pages/index/index', scene: 1007, query: { shareBatch: 'd02-demo' } })`。确认新增一条 `external_entry` 的 `entry_open`。重复同一组回调应保持条数。再次点击日落预设，确认 `calculate_success` 使用新会话，`pageInstanceId` 沿用切后台前的值。
  - 在同一控制台模拟长时返回，依次执行 `getApp().onHide()`、`getApp().backgroundedAt -= 30 * 60 * 1000`、`getApp().onShow({ scene: 1089 })`。确认新增一条 `background_timeout` 的 `entry_open`，且会话 ID 更新。真机冷热启动、实际前台回调参数及实时日志到达均待验证。若系统已回收进程，重新打开应记录 `cold_start`。
- 2026-11-24 · D03。App 和已注册页面统一使用 `eventVersion: 1`、独立 `eventId` 和运行环境字段。计算器、清单、使用说明每次 `onShow` 都记录 `page_view`，同一页面实例保留 `pageInstanceId`。单条日志含 `[EVENT] ` 前缀最多 768 个 UTF-8 字节。载荷按事件白名单筛选，预设用 `sceneKey` 表示，计算仅保留字段组合和风险分类。
  - 自动验收通过。运行 `npm test` 和 `node --test test/app-entry.test.js`。覆盖三页切换和重新展示、冷热启动关联、同一时刻生成的事件 ID、超长文本过滤、UTF-8 字节预算、旧版日志和日志接口异常降级。本机监控的现有 `parseEventMessage` 也通过了模拟旧版日志和实际新序列化输出的解析检查。
  - 微信开发者工具手工复测待做。普通编译后，在 AppService 控制台过滤 `[EVENT]`。按计算器 → 清单 → 使用说明 → 计算器切换。确认一条 `entry_open` 和四条 `page_view`，各条 `eventId` 不重复，`sessionId` 和 `entryId` 一致，两条计算器访问的 `pageInstanceId` 相同。
  - 在计算器点击「日落」，确认 `calculate_success` 的 `sceneKey` 为 `sunset`，环境为 `develop`；在清单填写测试名称后切到使用说明，检查访问事件的 `payload` 为空对象。复制完整事件日志行，可在本地 Node 中用 `Buffer.byteLength(line, 'utf8')` 核对 768 字节预算。
  - 真机切页和前后台回调顺序、体验版环境标记及微信实时日志到达均待验证。
- 2026-11-25 · D04。App 启动和新外部入口识别已登记的渠道与活动，在 `entry_open` 记录 `firstSource` 和 `currentSource`。首次来源按本地存储记录，缺失或非法入口归为 `unknown`。读失败时首次来源暂记 `unknown`，已有记录保留；写失败时使用本进程首次观测值，下次新入口重试。计算事件可通过 `entryId` 关联本次来源。首次来源口径为当前小程序本地存储，用户级去重留待后续日次。
  - 自动验收通过。运行 `npm test` 和 `node --test test/app-entry.test.js`。覆盖两条渠道入口、冷热启动、重复前台回调、自然回访、坏参数、损坏的来源记录、读写故障及恢复后的计算事件关联。
  - 微信开发者工具手工复测待做。在测试环境从 AppService 控制台执行 `wx.removeStorageSync('growthFirstSource')`，再自定义编译，启动页面填 `pages/index/index`，启动参数填 `channel=tutorial&campaign=sunset`。过滤 `[EVENT]`，应只有一条 `cold_start`，两个来源都为 `tutorial` / `sunset`。
  - 在同一 AppService 控制台执行 `getApp().onHide()`，再执行 `getApp().onShow({ path: 'pages/index/index', scene: 1007, query: { channel: 'photo_club', campaign: 'sunset_walk' } })`。应新增一条 `external_entry`，本次来源为 `photo_club` / `sunset_walk`，首次仍为 `tutorial` / `sunset`。重复这组回调应保持入口条数；点击「日落」后，`calculate_success` 应沿用该热启的 `entryId`。
  - 保留存储，重新冷编译同一页面，清空启动参数。本次来源应为 `unknown`，首次来源仍为 `tutorial` / `sunset`。再用 `channel=tutorial&campaign=sunset_walk` 自定义编译，确认本次来源为 `unknown`，计算器可正常使用。
  - 真机冷热启动、渠道路径的实际传参及微信实时日志到达均待验证。
- 2026-11-26 · D05。新增 Python 3 监控 CLI `scripts/growth-event-import.py`。按北京时间的 `report_date` 导入指定日期范围，在独立 SQLite 中保存去重键、日期、事件名、版本、应用版本和环境。新版按全局事件 ID 保留首次导入记录，旧版按监控事件投影的稳定摘要去重。JSON 报告给出库内去重后的版本计数和日期覆盖，以及本次导入的坏行、重复和不支持版本计数。可选的 `--runs` 识别已采集且日志总数为零的日期；仅有事件的日期列在 `eventOnlyDates`，两类证据都缺失的日期列在 `missingDates`。
  - 历史数据支持监控的 `realtime_events.jsonl`。新版覆盖统计使用保留 `[EVENT]` 原始字段的 `realtime_log_messages.jsonl` 脱敏副本。现有 `realtime_events.jsonl` 投影省略 `eventVersion` 和 `eventId`，其中的无版本记录归入 `legacy`。涉及新版的日期应只用消息导出，以免同一新版事件从两种导出各计一次。
  - 自动验收通过。运行 `npm test` 和 `node --test test/growth-event-import.test.js`。覆盖旧导出与旧消息去重、小程序实际序列化的新版事件按 ID 去重、重复导入、跨月缺日、真实零日志、坏行、未知版本和读取失败后整批回滚。
  - 终端手工复测通过。在临时目录按下方内容生成合成输入，连续两次使用同一 SQLite 路径。首次 `inserted=2`，重导 `inserted=0`、`duplicates=2`。两次均应有旧版和新版各 1 条、坏行 1 条、11 月 2 日为零日志、11 月 3 日为缺日。

    ```bash
    d05_tmp=$(mktemp -d)
    cat > "$d05_tmp/realtime_log_messages.jsonl" <<'JSONL'
    {"report_date":"2026-11-01","message":"[EVENT] {\"event\":\"page_view\",\"appVersion\":\"1.2.0\"}"}
    {"report_date":"2026-11-01","message":"[EVENT] {\"event\":\"page_view\",\"eventVersion\":1,\"eventId\":\"evt_demo_abc_1\",\"environment\":\"trial\"}"}
    {"report_date":"2026-11-01","message":"[EVENT] {"}
    JSONL
    cat > "$d05_tmp/runs.jsonl" <<'JSONL'
    {"report_date":"2026-11-02","realtime_log_total":0}
    JSONL
    for d05_attempt in 1 2; do
      python3 scripts/growth-event-import.py "$d05_tmp/realtime_log_messages.jsonl" \
        "$d05_tmp/events.sqlite" 2026-11-01 2026-11-03 --runs "$d05_tmp/runs.jsonl"
    done
    ```

  - 真实监控导出对账、微信真机和实时日志到达待验证。

- 2026-11-27 · D06。现有事件导入 CLI 增加 `--monitor-sqlite`。通过只读 SQLite 连接读取监控消息表，以服务端环境变量 `GROWTH_IDENTITY_KEY` 提供的 32 字节十六进制密钥对监控标为 `openid` 的字段生成 HMAC-SHA-256 摘要。每个小程序使用独立密钥，重导使用同一密钥，换密钥时使用新的分析库。输出库须由当前用户独占，新建库权限为 `0600`。原始身份和密钥均不写入分析库，JSON 报告只输出计数和比例。
  - `identityCoverage` 按全窗口和逐日汇总，分母为已接纳的去重事件。缺失、格式无效或同一事件出现冲突的摘要计入 `withoutDigest`。有事件但无摘要时为 `unavailable`、比例为 0，无事件时比例为 `null`。旧 JSONL 继续导入，已有事件可从监控 SQLite 重导补齐摘要。同一日期使用一种消息来源，沿用 D05 的事件去重口径。
  - 自动验收通过。运行 `npm test` 和 `node --test --test-name-pattern='D06' test/growth-event-import.test.js`。覆盖跨日稳定、账号区分、重导补齐、缺失与冲突降级、重导幂等、密钥及输出权限校验。
  - 终端手工复测通过。以下命令使用合成监控库。首次新增 5 条，重导新增 0 条并识别 5 条重复。两次覆盖率均为 3/5，11 月 1 日为 `complete`、2 日为 `partial`、3 日为 `unavailable`、4 日比例为 `null`。末行 `(3, 2)` 表示 3 条事件有摘要、共 2 种摘要。

    ```bash
    (
      set -e
      d06_tmp=$(mktemp -d)
      trap 'rm -rf -- "$d06_tmp"' EXIT
      python3 - "$d06_tmp/monitor.sqlite" <<'PY'
    import json, sqlite3, sys
    with sqlite3.connect(sys.argv[1]) as db:
        db.execute("""CREATE TABLE realtime_log_messages (
            report_date TEXT, message_id TEXT, timestamp INTEGER, level INTEGER,
            url TEXT, traceid TEXT, marker TEXT, message TEXT, openid TEXT)""")
        for index, (day, subject) in enumerate([
            (1, 'synthetic-A'), (2, 'synthetic-A'), (2, 'synthetic-B'), (2, None), (3, None)
        ], 1):
            event = dict(event='page_view', eventVersion=1, eventId=f'evt_demo_event_{index}')
            db.execute("""INSERT INTO realtime_log_messages
                (report_date, message_id, message, openid) VALUES (?, ?, ?, ?)""",
                (f'2026-11-{day:02}', str(index), '[EVENT] ' + json.dumps(event), subject))
    PY
      export GROWTH_IDENTITY_KEY=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
      for d06_attempt in 1 2; do
        python3 scripts/growth-event-import.py "$d06_tmp/monitor.sqlite" \
          "$d06_tmp/events.sqlite" 2026-11-01 2026-11-04 --monitor-sqlite
      done
      python3 - "$d06_tmp/events.sqlite" <<'PY'
    import sqlite3, sys
    with sqlite3.connect(sys.argv[1]) as db:
        print(db.execute("SELECT COUNT(*), COUNT(DISTINCT subject_digest) FROM event_identities").fetchone())
    PY
    )
    ```

  - 真实监控覆盖率、平台字段语义及微信真机验证待做。在受限监控环境中，用同一测试账号跨日、跨设备各触发一次事件，再用另一测试账号触发事件。核对同账号摘要一致、不同账号摘要有别，并核对缺失字段的实际比例，只记录核验结果。平台身份语义验证通过前，用户级指标标记为不可用。

- 2026-11-28 · D07。计算器首页直接展示云流动、日落和星空三张场景卡片。「更多场景」可展开车流、人群和植物。每张卡片显示拍摄条件、参考拍摄时长、成片时长、帧速率和间隔范围。点击卡片会运行现有计算器、回填结果并保存历史。
  - 自动验收通过。运行 `npm test` 和 `node --test --test-name-pattern=D07 test/pages-index.test.js`。覆盖首页模板的卡片字段和点击绑定、六个场景的计算和历史保存、更多场景展开与收起，以及编辑、回填历史或重置时清除卡片选中状态。
  - 微信开发者工具手工复测待做。普通编译进入「计算器」，用窄屏模拟器确认首页三张卡片的名称、拍摄条件和参考参数均可读。依次点击云流动、日落和星空，确认卡片标为「已选」，向下查看表单中的拍摄间隔和总张数，预期分别为 12.00 秒／300 张、14.40 秒／375 张和 36.00 秒／300 张。
  - 展开「更多场景」，依次选择车流、人群和植物，预期分别为 2.40 秒／250 张、3.60 秒／250 张和 144.00 秒／300 张。收起后确认当前计算结果仍可查看。点击「重置」，手动输入拍摄 10 分钟和成片 10 秒，用默认 25 fps 计算，预期为 2.40 秒／250 张。展开历史并点击一条记录确认可回填。
  - 微信真机验证待做。在 iOS 和 Android 上分别检查窄屏文字换行、卡片点击及「更多场景」展开后的计算结果。

- 2026-11-29 · D08。计算器首页「手动计算」默认引导填写拍摄时长（分钟）和成片时长（秒），使用 25 fps 计算并给出拍摄间隔和总张数。帧速率、拍摄间隔和总张数可在「高级参数」中编辑，收起时保留已填参数并显示摘要。重新计算沿用求解依据，避免把已舍入的自动值作为输入。拍摄间隔舍入为 0 秒时提示调整参数。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D08 test/pages-index.test.js`。覆盖首页交互绑定、两项时长计算及重算、高级参数收起后参与计算、历史回填及编辑、旧历史兼容和过短间隔。
  - 微信开发者工具手工复测待做。普通编译进入「计算器」，在「手动计算」只填拍摄时长 10 分钟和成片时长 10 秒。确认高级参数默认收起、帧速率显示 25 fps。点击「计算」，应显示「每隔 2.40 秒拍一张，共 250 张」。改填 1 分钟和 13 秒，计算后点击「重新计算」，两次均应显示 0.18 秒／325 张。
  - 点击「重置」，展开高级参数。填拍摄时长 10 分钟、帧速率 24 fps、拍摄间隔 2.5 秒，留空成片时长和总张数。收起后应显示 24 fps 和输入间隔，点击「计算」应补齐 10 秒成片和 240 张。再次重置，展开历史并点刚保存的记录，确认回填同一结果。展开高级参数，把间隔改为 2 秒后重算，应显示成片 12.50 秒和 300 张。
  - 微信真机验证待做。在 iOS 和 Android 上分别复测两项输入、高级间隔的小数录入、结果可读性和历史回填。

- 2026-11-30 · D09。计算器首页根据当前填写的独立参数实时提示可补的字段。已自动算出的字段不充当输入。只填成片时长和总张数时，提示还需拍摄时长或拍摄间隔。缺项、零值、负值和无效数字通过 `input_validation_failed` 记录，校验提示保留在表单中。张数舍入为零、间隔太短和结果超出范围通过 `calculate_failed` 记录，已有冲突流程继续使用冲突事件。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D09 test/pages-index.test.js test/app-entry.test.js`。专项覆盖五种独立组合、空白、依赖组合、零值和错误输入、隐藏字段展开、修改后成功保存，以及失败事件的序列化。
  - 微信开发者工具手工复测待做。普通编译进入「计算器」，清空表单后点「计算」，应提示填写两个时长。只填成片 10 秒，再展开高级参数填总张数 250，应随输入提示补拍摄时长或拍摄间隔。补拍摄时长 10 分钟后点击「计算」，应得到 2.40 秒／250 张。每次重置后，用拍摄 10 分钟、成片 10 秒、间隔 2.4 秒和 250 张中的任一独立组合复算。五组为拍摄时长分别配成片时长、间隔或张数，以及间隔分别配成片时长或张数。
  - 在 AppService 控制台过滤 `[EVENT]`。重置后输入拍摄 0 分钟和成片 10 秒，点击「计算」，确认表单提示拍摄时长必须大于 0，并出现 `input_validation_failed`。再改为拍摄 1 分钟和成片 600 秒，确认提示间隔太短，并出现带 `invalid_interval_result` 的 `calculate_failed`。将成片改为 10 秒并重新计算，应得到 0.24 秒／250 张，历史应只新增这次成功计算。
  - 微信真机验证待做。在 iOS 和 Android 重复以上表单步骤，检查窄屏补项提示的可读性、零值录入和修改后的恢复。

- 2026-12-01 · D10。计算结果卡直接显示两位小数的拍摄间隔和整数总张数，小数间隔提供设备精度提示。每次成功求解分配一个 `planId`，历史回填和复制沿用该方案的 ID，旧历史在读取时补齐 ID。选预设自动生成时只记录 `calculate_success`。手动计算成功、点击「使用方案」及复制成功分别记录 `plan_effective_use`，`action` 依次为 `calculate`、`use_plan` 和 `copy_result`。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D10 test/pages-index.test.js test/app-entry.test.js`。覆盖结果卡绑定、小数精度、预设展示和主动使用、参数编辑清除旧结果、复制成功与失败、切换方案后才完成的复制回调、历史重载和存储读取失败后的恢复。
  - 微信开发者工具手工复测待做。普通编译进入「计算器」，在 AppService 控制台过滤 `[EVENT]`。点「日落」，保持高级参数收起，查看结果卡是否显示「每隔 14.40 秒拍一张，共 375 张」和小数间隔提示。此时应有 `source=preset` 的 `calculate_success`。再点「使用方案」，应新增 `action=use_plan` 的 `plan_effective_use`，其 `planId` 与生成事件一致。点「复制结果」，应出现同 ID 的 `copy_result` 和 `action=copy_result` 的 `plan_effective_use`，粘贴后核对方案内容。
  - 改填拍摄时长 1 分钟和成片时长 13 秒，编辑时应隐藏旧结果卡。保持 25 fps，点「计算」，确认结果为 0.18 秒／325 张，生成与主动使用事件使用同一新 ID，主动使用的 `action=calculate`。展开历史并回填刚才的日落记录，确认恢复 14.40 秒／375 张，`history_load` 与再次点击「使用方案」沿用日落方案 ID。
  - 微信真机和实时日志到达待验证。分别在 iOS 和 Android 检查窄屏结果卡、小数提示和剪贴板，再核对体验版实时日志中的方案 ID。

- 2026-12-02 · D11。计算器遇到冲突时列出可行的参数组合，逐项显示原值、重算值和单位。选择依据后生成一份结果并保存历史，取消保留原输入。冲突提示、选择与成功结果通过同一 `planId` 关联。拍摄提醒进入视口时记录 `risk_warning_display`，点击「已了解拍摄提醒」记录一次 `risk_warning_handle`，风险命中类型仍见 `calculate_success`。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D11 test/pages-index.test.js test/app-entry.test.js`。专项 5 项通过，覆盖两个依据的前后值与重算、取消保留输入和历史、风险展示及确认去重、历史回填、页面绑定和事件序列化。
  - 额外诊断中，整套测试共用一个 Node 进程时，D05 的模拟日志管理器受模块缓存影响，漏收一条模拟事件。默认隔离的全量测试通过，单跑 `node --experimental-test-isolation=none --test test/growth-event-import.test.js` 也通过。
  - 微信开发者工具手工复测待做。首页展开高级参数，填拍摄 10 分钟、成片 10 秒、间隔 2 秒，保持 25 fps，总张数留空。点「计算」核对预览，再点「取消，保留输入」，确认三个原值及历史条数不变。再次计算，按拍摄时长和拍摄间隔重算，应将成片从 10 秒改为 12 秒，得到 300 张。重置并重复原输入，改按拍摄时长和成片时长重算，应将间隔从 2 秒改为 2.4 秒，得到 250 张。每次接受只增加一条历史。
  - 真机和体验版实时日志待验证。在 iOS 和 Android 选择「星空」，向下滚动到长时拍摄提醒，点击「已了解拍摄提醒」，确认界面显示「已确认提醒」。核对该方案的命中、展示、确认三个事件及相同的方案 ID。滚动离开并返回应保持一次展示和一次确认。改选「日落」应清除提醒，再从历史回填星空，应能重新查看并确认。

- 2026-12-03 · D12。开发版计算器首页新增「开发者自测 · 分享方案」。可从当前结果生成 v1 路径，粘贴后用同一求解器恢复场景、帧速率、间隔和张数。路径上限为 512 个 ASCII 字符，只携带版本、场景、随机批次、帧速率和两个独立正数参数。拍摄时长用分钟，成片时长和间隔用秒，总张数为整数。导出使用舍入前的输入，并核对重算结果；旧历史或多输入结果无法用一组独立参数准确还原时会提示重新计算。成功导入记一次自测求解，失败保留当前表单和历史。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D12 test/pages-index.test.js`。专项 4 项通过，覆盖五种独立组合的小数回环、六个场景、版本和长度边界、非法参数及失败后的手动计算。
  - 微信开发者工具手工复测待做。普通编译进入计算器，点「日落」，在页底点「生成当前方案路径」，再回到表单点「重置」。点「导入并重算」，应重新选中日落，结果为 25 fps、14.40 秒／375 张。手动输入拍摄 10 分钟、成片 10.0199 秒后重复生成与导入，应两次都得到 2.40 秒／250 张，路径中的成片时长应保留 10.0199。
  - 分别将有效路径中的 `v=1` 改成 `v=2`、将拍摄时长改为 0、在末尾粘贴 513 个数字，再点导入。每次应提示路径无效，表单与历史条数保持原值。重置后填拍摄 10 分钟和成片 10 秒，手动计算应得到 2.40 秒／250 张。微信真机上的输入、提示与还原效果待验证。

- 2026-12-04 · D13。计算器结果下方的「分享给好友」和微信转发菜单可生成带 v1 方案路径的原生卡片。修改预设后重算会保留场景，每次转发分配新的分享批次。好友冷启动打开卡片后，计算器校验独立参数、重新求解并写入本地历史。空表单分享通用首页，损坏的方案提示用户继续手动计算。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D13 test/pages-index.test.js test/app-entry.test.js`。专项 3 项通过，覆盖修改日落后转发至独立页面、体验版模拟冷启动的事件关联、坏参数与通用入口回退。
  - 双设备手工复测待做。在均有体验版权限的两个微信测试账号上操作。设备 A 选择「日落」，将拍摄时长从 90 分钟改为 45 分钟，保留成片 15 秒、25 fps，点击「计算」。核对 7.20 秒／375 张，点击「分享给好友」，将卡片发给设备 B。
  - 设备 B 在小程序进程已结束的状态下点开卡片。确认日落卡片标为「已选」，表单显示 45 分钟、15 秒和 25 fps，结果为 7.20 秒／375 张。点击「使用方案」。核对体验版日志中 A 的 `share_intent` 与 B 的 `shared_plan_open` 具有相同 `shareBatch`，B 的 `plan_effective_use` 使用 B 恢复出的 `planId`。仅打开卡片时应无主动使用事件。微信真机卡片传递、冷启动和实时日志到达均待验证。

- 2026-12-05 · D14。好友卡片热启动进入计算器时先显示间隔和张数。点「保留当前编辑」可继续填写原表单；点「载入方案」才重算、保存一条历史并记录一次 `shared_plan_open`。连续收到同一入口回调会沿用已有选择。损坏或无法求解的卡片提示路径无效并保留编辑。
  - 自动验收通过。`npm test` 的 5 个测试文件均通过。`node --experimental-test-isolation=none --test --test-name-pattern=D14 test/app-entry.test.js` 的 2 项专项测试均通过，覆盖重复进入、接受与拒绝、热启动时重新创建页面、过期按钮、同批次坏参数、无网络请求的本地恢复，以及失效后继续手动计算。
  - 微信开发者工具手工复测待做。普通编译进入计算器，填拍摄时长 17.5 分钟，记下历史条数。在 AppService 控制台执行下列代码模拟好友卡片热启动。应出现 7.20 秒／375 张的预览。点「保留当前编辑」，确认 17.5 和历史条数保留。再次执行 `openCard(card)` 应保持表单；执行 `openCard({ ...card, shareBatch: 'share_demo_card_2' })`，点「载入方案」，应选中日落、显示 45 分钟／15 秒，历史增加一条。执行 `openCard({ ...card, v: '2' })` 应提示路径无效并保留结果。

    ```js
    const card = { v: '1', sceneKey: 'sunset', shareBatch: 'share_demo_card_1', fps: '25', duration: '45', finalDuration: '15' }
    function openCard(query) {
      const page = getCurrentPages().slice(-1)[0]
      page.onHide()
      getApp().onHide()
      getApp().onShow({ path: 'pages/index/index', scene: 1007, query })
      page.onShow()
    }
    openCard(card)
    ```

  - 双真机与体验版实时日志待验证。设备 A 将上述日落方案分别生成两张好友卡片。设备 B 填入 17.5 分钟后将小程序切到后台，依次从聊天打开两张卡片，第一张保留编辑，第二张在看到预览后断网再载入。核对表单、结果和历史，恢复网络后检查接收事件及批次的实际到达情况。

- 2026-12-06 · D15。计算器结果下方可点「生成拍摄海报」。海报按当前结果显示场景、拍摄时长、成片时长、帧速率、间隔和总张数，手动计算显示「手动方案」。底部标明通用码可打开计算器，并提示按图中参数填写。修复了绘制页脚时缺少版本常量导致的生成失败，导出区域覆盖整张画布。
  - 自动验收通过。`npm test` 的 5 个测试文件通过。`node --experimental-test-isolation=none --test --test-name-pattern=D15 test/pages-index.test.js` 的 2 项专项通过。模拟首页选择日落、画布不可用后重试、绘制参数和通用码并导出 750×1000 PNG。分享或保存接口缺失及普通失败时转预览，拒绝相册权限时提示去设置，取消操作时保留当前结果。
  - 微信开发者工具手工复测待做。首页选「日落」→「生成拍摄海报」→「预览图片」，核对日落、90 分钟、15 秒、25 fps、14.4 秒和 375 张，检查底部完整显示通用码。返回后把拍摄时长改为 45 分钟，重新计算并生成海报，应保留日落，间隔变为 7.2 秒，总张数仍为 375。
  - 失败复测可在开发者工具 AppService 控制台执行 `const page = getCurrentPages().slice(-1)[0], original = page.getShareCanvasNode`，再执行 `page.getShareCanvasNode = () => Promise.reject(new Error('demo'))`。点生成应提示重试并保留结果。执行 `page.getShareCanvasNode = original` 后再次生成应出现图片菜单。
  - iOS、Android 真机、扫码落点及相册权限交互待验证。分别生成日落海报，打开图片分享菜单并取消，再选「保存到相册」。首次拒绝授权应提示去设置，授权后重试并检查相册中整张海报。用另一台设备扫图中通用码，应进入计算器首页。

- 2026-12-07 · D16。事件导入 CLI 新增只读分享报表。按环境用 `shareBatch` 关联发起与接收，用接收者的 D06 身份摘要和恢复出的 `planId` 关联有效使用。排除自打开，同一接收者和批次按首次打开去重。有效使用归给最近一次匹配且仍在窗口内的打开，允许恰好在首次打开后 168 小时发生的使用。仅将窗口已完全落在北京时间已结算日期内的接收计入转化率。报表输出聚合分子、分母、待成熟数及采集和身份覆盖状态。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D16 test/growth-event-import.test.js`。专项通过。合成日志两次运行均得到 4 个成熟接收者与批次组合、2 个转化、50% 转化率及 1 个待成熟组合。覆盖不同批次、跨日报表、重复打开与有效使用、自打开、截止点、未核验身份、缺失摘要、采集缺日和导出缺行，并核对分析库内容保持一致。
  - 终端手工复测使用已有 D06 分析库、对应的脱敏消息 JSONL 和脱敏 `runs.jsonl`。消息保留 `report_date` 和完整结构化事件的 `message`，从最早相关分享发起和首次打开起提供历史，覆盖至最后一个已结算日。采集摘要保留 `report_date`、`status` 和 `realtime_log_total`。以下示例日期可按试验调整。先运行命令，确认身份状态为 `identity_unavailable`。D06 身份语义和稳定性核验通过后，追加 `--verified-identity` 重跑。核对 `observed.matureConvertedPairs` 和 `observed.maturePairs`，再临时用一份缺日的采集摘要运行，确认缺日列出且转化率为空。

    ```bash
    python3 scripts/growth-event-import.py /path/to/redacted-messages.jsonl \
      /path/to/d06-analysis.sqlite 2026-12-01 2026-12-09 \
      --share-report --environment trial --runs /path/to/redacted-runs.jsonl
    ```

  - 微信双真机、真实监控导出及身份核验待做。体验版用账号 A 分享日落方案，A 自打开并点击「使用方案」，账号 B 重复打开同一卡片并多次点击「使用方案」。确认 B 恢复的是同批次方案。等待 B 的首次打开满 168 小时且截止日已结算后，用覆盖整段试验的脱敏输入重跑。在独立试验样本中预期排除 A，B 计一个成熟组合和一次转化。

- 2026-12-08 · D17。运营可在 `utils/attribution.js` 按渠道登记活动及对应的计算器场景，`scripts/growth-channel-entry.cjs` 读取同一登记表并生成小程序页面路径、启动参数和试验清单。首批登记「教程／日落」和「摄影社团／日落活动」。计算器冷启动时载入对应预设，热启动时由用户选择载入或保留编辑。`entry_open` 记录登记场景和本次／首次来源，主动使用可通过 `entryId` 关联。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D17 test/app-entry.test.js`。全量 5 个测试文件通过，专项 3 项通过。覆盖生成路径进入同一场景、来源区分与主动使用关联、未登记或不匹配参数、热启动取消与确认、重复回调及过期确认。
  - 终端复测通过。前两条生成命令分别输出日落试运行路径及清单，最后一条以退出码 1 拒绝未登记的场景组合。

    ```bash
    node scripts/growth-channel-entry.cjs --list
    node scripts/growth-channel-entry.cjs tutorial sunset sunset
    node scripts/growth-channel-entry.cjs photo_club sunset_walk sunset
    node scripts/growth-channel-entry.cjs tutorial sunset stars
    ```

  - 微信开发者工具手工复测待做。用空白测试存储，分别将两份输出的 `page` 和 `query` 填入自定义编译的启动页面和启动参数。先编译教程入口，再保留存储冷编译社团入口。两次均应显示日落和 14.40 秒／375 张。在 AppService 控制台过滤 `[EVENT]`，确认 `entry_open` 的 `sceneKey` 均为 `sunset`，`currentSource` 分别为 `tutorial/sunset` 和 `photo_club/sunset_walk`，`firstSource` 均为 `tutorial/sunset`。每次点「使用方案」，核对 `plan_effective_use` 的 `entryId` 与本次入口一致。将启动参数的 `sceneKey` 改为 `stars` 后冷编译，应进入普通计算器，仍可手动计算。
  - 体验版真机和实时日志待验证。在授权测试设备先从教程入口打开，修改拍摄时长为 17.5 分钟后切到后台，再从社团入口返回。点「保留编辑」应保留 17.5 分钟。切到另一个渠道入口，在确认框点「载入」应显示日落结果。核对实际入口传参、日志到达及主动使用事件归因。

- 2026-12-09 · D18。计算结果可命名保存为本地拍摄计划，本机保留最近保存的一份。重启后，从「清单」点「再次使用」可回到计算器并恢复场景、参数和结果。写入失败时保留原计划、当前结果和名称草稿。保存成功和再次使用分别记录 `save_plan`、`reuse_plan`，沿用方案 ID。名称仅保存在本机。
  - 自动验收通过。运行 `npm test`、`node --experimental-test-isolation=none --test --test-name-pattern=D18 test/app-entry.test.js` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D16 test/growth-event-import.test.js`。全量 5 个测试文件、D18 专项 2 项、D16 回归 1 项通过。覆盖模拟冷启动、再次使用时恢复原张数和场景、清单与历史兼容、名称校验、读写和切页失败后重试，以及分享报表识别两种新增的有效使用动作。
  - 微信开发者工具手工复测待做。普通编译，在计算器选「日落」，点「保存为拍摄计划」，输入「周末日落」并保存。保留本地缓存，重新冷编译。切到「清单」，核对计划名称及 14.4 秒／375 张。点「再次使用」，应回到计算器，显示 90 分钟、15 秒、25 fps 和 14.40 秒／375 张，日落卡片为「已选」。在 AppService 控制台过滤 `[EVENT]`，核对保存和再次使用的 `planId` 相同且日志没有计划名称。再切回清单并只查看计划，确认 `reuse_plan` 条数不变。
  - 存储失败手工复测待做。保留上一份计划，在计算器选择「云流动」，新建名称「云层试拍」。在开发者工具的 AppService 控制台执行下方代码模拟计划写入失败。点「保存计划」，应提示重试并保留名称和计算结果。可切到「清单」确认原计划仍为「周末日落」。回到计算器，执行 `wx.setStorageSync = d18OriginalSetStorage`，再点「保存计划」，确认清单中的计划变为「云层试拍」及 12 秒／300 张。

    ```js
    const d18OriginalSetStorage = wx.setStorageSync
    wx.setStorageSync = function (key, value) {
      if (key === 'savedShootingPlan') throw new Error('D18 simulated write failure')
      return d18OriginalSetStorage.call(wx, key, value)
    }
    ```

  - iOS、Android 真机和体验版实时日志到达待验证。在两端分别保存后结束小程序进程，重新进入「清单」载入计划，核对持久化、切回计算器和实际日志。

- 2026-12-10 · D19。首次打开「清单」会将旧单清单迁移为一个有固定 ID 的本地计划，保留名称、日期、有效自定义事项和勾选状态。计划写入后先读回核对，再标记迁移完成。迁移失败时保留旧数据和当前编辑，可在页面重试。旧清单没有关联的计算结果，迁移计划的方案快照为空。D18 保存的计算方案和计算历史仍可分别从原入口使用。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D19 test/pages-checklist.test.js test/app-entry.test.js`。全量 5 个测试文件及 D19 专项 6 项通过。覆盖旧数据和损坏字段、重复启动、部分写入、计划或完成标记写入失败、编辑重试，以及计算历史和 D18 方案兼容。
  - 微信开发者工具手工复测待做。使用独立测试缓存，普通编译后留在「计算器」，选「日落」产生一条历史并可保存一份 D18 计划。在 AppService 控制台写入下方合成旧清单，再首次打开「清单」。确认「清单拍摄计划」显示「日落试拍」、2026-12-12 及已勾选的「备用电池」。修改名称和勾选状态，保留缓存冷编译并重新打开「清单」，应保留修改且只有一份迁移计划。回到计算器从历史回填日落，并在清单确认 D18 方案仍可再次使用。

    ```js
    wx.setStorageSync('plannedEventChecklist', {
      eventName: '日落试拍',
      eventDate: '2026-12-12',
      checklist: [{ type: '设备', items: [{ text: '备用电池', checked: true }] }]
    })
    ```

  - 部分写入手工复测待做。另用一份空白测试缓存写入相同旧清单，在首次打开「清单」前于 AppService 控制台执行下方代码。进入清单后应看见原事项及迁移未完成提示。确认 `wx.getStorageSync('plannedEventChecklistMigrated')` 没有完成标记，修改名称后恢复 `wx.setStorageSync = d19OriginalSetStorage`，再点「重试清单存储」。应保存新名称和原勾选状态，并写入完成标记。

    ```js
    const d19OriginalSetStorage = wx.setStorageSync
    wx.setStorageSync = function (key, value) {
      if (key === 'shootingChecklistPlan') {
        return d19OriginalSetStorage.call(wx, key, { ...value, checklist: [] })
      }
      return d19OriginalSetStorage.call(wx, key, value)
    }
    ```

  - iOS 和 Android 真机迁移待验证。使用保留旧清单缓存的测试账号升级体验版，进入「清单」核对合成名称、日期和自定义勾选项，结束进程后重新打开，并从计算器回填升级前的计算历史。

- 2026-12-11 · D20。计算器每次保存结果都会新增一份本地拍摄计划。「清单」按最近保存顺序列出计划，可逐条修改名称和可选日期、确认删除或再次使用。D18 的单份计划会显示在列表中，首次成功修改计划数据时一并升级为列表格式。D19 的设备清单继续由「清单拍摄计划」管理。计划名称和日期仅存本机。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D20 test/app-entry.test.js`。全量 5 个测试文件及 D20 专项 3 项通过，覆盖同名计划并存、编辑后重启、按条目恢复、取消和确认删除、D18 单份计划兼容、D19 与历史回归，以及存储失败保留草稿并重试。
  - 微信开发者工具手工复测待做。普通编译进入计算器，分别选择「日落」和「云流动」，各点「保存为拍摄计划」，输入「周末日落」和「云层试拍」。「清单」应同时显示两份计划及各自的 14.4 秒／375 张和 12 秒／300 张。编辑「周末日落」，改名为「日落复拍」，选择 2026-12-14，点「保存修改」。保留缓存重新冷编译，再打开「清单」核对新名称、日期和另一份计划。点「日落复拍」的「再次使用」，应回到计算器并恢复日落结果。
  - 返回「清单」，点「日落复拍」的「删除」后先取消，确认两份计划仍在。再点删除并确认，核对只剩「云层试拍」。再次冷编译后应仍只显示「云层试拍」。返回计算器从历史回填日落，确认仍可恢复 14.40 秒／375 张。
  - iOS 和 Android 真机验证待做。在体验版分别复测日期选择、重启后的编辑持久化、取消和确认删除，以及剩余计划的再次使用。

- 2026-12-12 · D21。「清单」页每份已保存的拍摄计划都可展开「设备清单」。首次开启时可选择手机或相机模板，之后可添加、删除和勾选检查项。清单按本地计划 ID 保存，使用同一计算结果保存的多份计划也能各自维护。写入失败时保留原清单和待添加文字。检查项仅存本机。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D21 test/app-entry.test.js`。全量 5 个测试文件及专项 2 项通过，覆盖两种模板、增删和勾选、同一方案下的计划隔离、改名与重启后持久化、旧计划及旧清单兼容、存储失败和重试。
  - 微信开发者工具手工复测待做。普通编译，在计算器选择「日落」，将同一结果分别保存为「手机试拍」和「相机试拍」。打开「清单」，在两份计划的「设备清单」里分别选择「手机模板」和「相机模板」，核对手机清单含手机夹、相机清单含存储卡，所有事项初始未勾选。在手机计划勾选首项，添加「手机防雨套」，删除另一项时先取消再确认。打开相机计划确认事项和勾选状态保持原样。保留缓存冷编译，重新打开两份设备清单，核对手机计划的新增、删除和勾选均已保留，相机计划仍为原模板。
  - iOS 和 Android 真机待验证。在体验版分别测试模板创建、添加和删除事项、勾选及结束进程后的恢复。

- 2026-12-13 · D22。计算器首页显示最近创建或更新参数的三份拍摄计划。点「复制重拍」会生成独立计划，沿用拍摄方案、设备模板和自定义事项，重置日期和勾选状态，名称追加「（重拍）」。点所选计划的「重新计算」会回填原始计算输入，参数修改后由「更新拍摄计划」保存到所选条目。名称、日期和设备事项仍可在「清单」编辑。
  - 自动验收通过。运行 `npm test` 和 `node --experimental-test-isolation=none --test --test-name-pattern=D22 test/app-entry.test.js`。全量 5 个测试文件及专项 3 项通过，覆盖首页列表刷新与上限、复制和重算后重启、原计划和设备事项隔离、原始精度、旧版单计划兼容、读写失败、退出编辑及删除后的处理。
  - 微信开发者工具手工复测待做。普通编译后在计算器选择「日落」，保存为「周末日落」。在「清单」为该计划设置日期，选择「相机模板」，勾选第一项并添加「相机防雨套」。返回计算器，在「近期拍摄计划」点「复制重拍」。确认新增「周末日落（重拍）」，显示未安排日期和 14.4 秒／375 张。
  - 点副本的「重新计算」，确认回填 90 分钟、15 秒、25 fps。把拍摄时长改为 120 分钟，再点计算表单的「重新计算」和结果区的「更新拍摄计划」。保留缓存重新编译，确认首页的副本为 19.2 秒／375 张，原计划为 14.4 秒／375 张。在「清单」核对原日期及勾选状态。展开副本的设备清单，确认自定义事项已复制且所有事项未勾选，修改副本勾选后再核对原计划。
  - iOS 和 Android 真机待验证。在体验版分别复测复制、更新参数、结束进程后恢复两份计划及各自设备清单。

- 2026-12-14 · [修复] 首页场景和常用操作被折叠或挤出首屏。恢复 ☁️ 🌇 🌌 🚗 🚶 🌱 一排一点即算，五行参数可直接编辑，计算、复制、重置和历史一屏可达。计算值在原输入行高亮并标记「自动」，场景选中态和「•••」均有读屏属性，计算完成时页面留在原位。分享、海报、使用方案、保存、近期计划和参考说明从「•••」打开，历史按需展开。热启动收到好友方案时，在表单下方选择载入或保留当前编辑，风险、输入错误和冲突也在表单下方处理。D23 保持待办。
  - 自动验收通过。运行 `npm test`、`node --experimental-test-isolation=none --test --test-name-pattern='Homepage|D07|D08|D09|D10|D11|D12|D13|D14|D15|D18|D22' test/pages-index.test.js test/app-entry.test.js` 和 `git diff --check`。全量 5 个测试文件及专项 39 项通过，覆盖六个预设、手动求解、历史和分享回填、风险与冲突、保存重算、菜单关闭及海报处理中关闭。
  - 离线 WebKit 排版模拟通过。当次临时验收命令为 `node /tmp/timelapse-ux-check/render.cjs` 和 `timeout 45s xvfb-run -a python3 /tmp/timelapse-ux-check/browser.py /tmp/timelapse-ux-check/candidate.html`。在宽 320、375、390 px、可用高 480 px 下检查 20 种状态，覆盖默认、手动、六个预设、三份计划收起及展开、重算、菜单、历史和输入异常。三种宽度下常用控件最下缘均为 440 px，默认正文均为 22 个汉字，最窄的场景按钮为 46 × 44 px。
  - 微信开发者工具复测待做。用 320、375、390 宽度普通编译，在首页依次点六个 Emoji，核对间隔和张数分别为 12.00／300、14.40／375、36.00／300、2.40／250、3.60／250、144.00／300。确认一键选中、结果原位更新，并检查星空和植物的长时拍摄提醒。重置后手动输入拍摄 10 分、成片 10 秒，确认 25 fps 下计算得 2.40 秒／250 张。再编辑帧率、间隔和张数，测试错误与冲突处理、复制、重置和历史回填。
  - 使用测试缓存，从「•••」保存三份计划。重置后确认首屏仍可直接操作，再从「•••」进入近期计划，复制日落计划并重算，将拍摄时长改为 120 分后计算并更新副本。重启确认原计划为 14.40 秒／375 张，副本为 19.20 秒／375 张。iOS 和 Android 真机待复测原生键盘、读屏名称和选中态、菜单开关、剪贴板、海报与好友分享。用好友分享分别走冷启动恢复和热启动的载入／保留编辑路径。

- 2026-12-15 · D23。运营需要知道每天有多少人主动使用拍摄方案，以及这些人随后是否回来。只读报表按北京时间和单一运行环境输出去重人数、分子分母和覆盖状态，便于核对真实使用和回访。
  - `--usage-report` 按天汇总 `plan_effective_use` 的五种已有动作，区分当天首次有效使用和曾经有效使用。首次有效使用率的分母为历史中当日首次观测到访的人，分子为其中当日即有效使用的人，并按首个到访信号的来源、版本和场景分组。到访信号包括 `entry_open`、`page_view` 和有效使用，缺少来源或场景记为 `unknown`。自动生成预设的 `calculate_success` 单独出现时不计为有效使用。首次指输入历史范围内首次观测。
  - 以首次有效使用日为起点，分别计算第 1–7 日和第 1–28 日至少回访一次、再次有效使用一次的人数。同一用户在各窗口各计一次，完整结算后计入分母。未成熟人数单列。身份未经核验、摘要缺失、采集缺日或输入无法对齐时输出缺口，日指标和回访指标均为空。报表只读已有 D06 分析库，输出为聚合 JSON。
  - 自动验收通过。`npm test` 的 5 个测试文件通过。`node --experimental-test-isolation=none --test --test-name-pattern=D23 test/growth-event-import.test.js` 专项通过。合成样本的 7 日成熟人数为 4，回访 2 人，其中再次有效使用 1 人。28 日成熟人数为 3，回访 2 人，其中再次有效使用 1 人。覆盖跨日重复、预设只展示、窗口边界、真实零日志、缺日、缺行、缺身份和只读重复运行。`git diff --check` 通过。
  - 首屏复测通过。运行 `node --experimental-test-isolation=none --test --test-name-pattern='Homepage|D07|D08|D09|D10|D11|D12|D13|D14|D15|D18|D22' test/pages-index.test.js test/app-entry.test.js`，39 项通过。沿用 12 月 14 日的离线 WebKit 排版模拟，在 320／375／390 px、可用高 480 px 下复测 20 种状态，包含默认、手动、六个预设及三份计划。常用控件最下缘为 440 px，默认正文为 22 个汉字。
  - 终端复测可先重跑上述合成样本，再用同一批次的脱敏消息 JSONL、D06 分析库及采集摘要，确保输入从 `--history-start` 连续覆盖到最后一个已结算日。示例中的 12 月 1 日为输出起点，11 月 1 日为可观测历史起点。首次运行应显示 `identity_unavailable`，完成 D06 身份语义与稳定性核验后加 `--verified-identity` 重跑。用一份省略历史内某日的合成采集摘要重跑，应列出缺日且指标为空。

    ```bash
    python3 scripts/growth-event-import.py /path/to/redacted-messages.jsonl \
      /path/to/d06-analysis.sqlite 2026-12-01 2026-12-14 \
      --usage-report --environment trial --history-start 2026-11-01 \
      --runs /path/to/redacted-runs.jsonl
    ```

  - 真实监控汇总对账、D06 身份与日志到达核验、真实成熟回访数据均待验证。微信开发者工具和 iOS／Android 真机仍需按 12 月 14 日记录复测首屏、读屏和原生分享。

- 2026-12-16 · D24。运营需要知道保存过计划的人有多少会回来复用，以及各渠道的工时和费用对应多少可归因的有效使用。只读周报提供可对账的去重人数、分母、未知比例及单位费用。
  - `--weekly-report` 按北京时间统计从起始日起 7 个自然日内的 cohort，结束日为最后已结算日。计划复用以可观测历史中首个 `save_plan` 为起点，按首次保存日分组，统计第 1–28 日内再次使用已保存计划或复制重拍的人数，跨天和多次复用均按人计一次。满 28 日的用户进入分母，未成熟人数单列。沿用已有事件口径，更新计划参数也可能记录为 `save_plan`。
  - 按首个到访信号的渠道和活动汇总首次观测人数、首日有效使用人数及有效使用 cohort 的 7／28 日成熟回访。缺少已登记渠道活动组合的到访归入 `unknown`，同时给出首次观测和首日有效使用中的未知人数、分母及比例。采集、事件或身份覆盖不足时，人数、比例和单位费用留空，并输出缺口、重复计数及 JSONL 输入的 SHA-256，供核对样本。
  - 可选 `--costs` 读取每周每渠道活动一条的投入 JSONL，工时用整数分钟，直接费用用人民币分。字段缺失或为 `null` 会标记缺项，明确填 `0` 表示零投入。同值重复合并，同组的冲突记录标记待核对。单位直接费用分别使用首访和首日有效人数作为分母。
  - 自动验收通过。运行 `npm test`、`node --experimental-test-isolation=none --test --test-name-pattern=D24 test/growth-event-import.test.js` 和 `git diff --check`。合成样本中 4 位成熟保存用户有 2 位复用，5 位首次观测用户有 2 位来源未知，3 位首日有效使用者有 1 位来源未知。覆盖同日、跨日重复、28 日边界、未成熟、缺日、缺行、缺身份、缺费用、明确零费用、费用冲突和只读重跑。
  - 首屏专项 39 项通过，命令同 12 月 15 日。使用 12 月 14 日的离线 WebKit 排版脚本，复测 320／375／390 px、可用高 480 px 的 20 种状态，覆盖默认、手动、六个预设及三份计划。常用控件最下缘为 440 px，默认正文为 22 个汉字。
  - 终端复测先运行 D24 合成测试，再用同一批次的脱敏消息、D06 分析库和连续采集摘要运行示例。以下将 11 月 1–7 日作为周 cohort，结算到 12 月 5 日以覆盖 28 日随访。在完成 D06 身份语义与稳定性核验前省略 `--verified-identity`，输出应为 `identity_unavailable`。投入文件可用下方合成行检查零费用，再将 `direct_cost_fen` 改为 `null` 确认缺项和单位费用留空。

    ```json
    {"week_start":"2026-11-01","channel":"tutorial","campaign":"sunset","material_minutes":60,"activity_minutes":0,"direct_cost_fen":0}
    ```

    ```bash
    python3 scripts/growth-event-import.py /path/to/redacted-messages.jsonl \
      /path/to/d06-analysis.sqlite 2026-11-01 2026-12-05 \
      --weekly-report --environment trial --history-start 2026-10-31 \
      --runs /path/to/redacted-runs.jsonl --costs /path/to/weekly-costs.jsonl
    ```

  - 真实身份和日志到达、渠道投入及监控汇总对账待验证。微信开发者工具和 iOS／Android 真机仍需按 12 月 14 日记录复测首屏、读屏、分享恢复和三份计划路径。

- 2026-12-17 · D25。用户读完日落、云流动或星空教程后需要立即试算。三个入口均可一次点选恢复可编辑的场景参数，并原位算出间隔和张数。
  - 在现有「使用说明」的场景预设段加入三条拍摄提示和对应的计算按钮，直接复用现有预设。外部教程路径加入云流动和星空，沿用日落的渠道入口规则。有效路径冷启动直接载入，热启动沿用「载入」或「保留编辑」。失效路径可继续手动计算，热启动时保留已有编辑。日报和周报识别三个活动。
  - 自动验收通过。运行 `npm test`、`node --experimental-test-isolation=none --test --test-name-pattern=D25 test/app-entry.test.js test/growth-event-import.test.js`、`node --experimental-test-isolation=none --test --test-name-pattern='D17|D25|Homepage|D07|D08|D09|D10|D11|D12|D13|D14|D15|D18|D22' test/app-entry.test.js test/pages-index.test.js` 和 `git diff --check`。全量 5 个文件、D25 专项 5 项和首页及入口回归 46 项通过。合成数据验证三场景分别归因，重复事件和费用行去重，缺日及缺费用如实显示。
  - 离线 WebKit 排版模拟通过。用 12 月 14 日的临时脚本重新渲染当前检出，在宽 320／375／390 px、可用高 480 px 下检查了默认、手动、六个预设、三份计划等 20 种状态。常用控件最下缘均为 440 px，默认正文 22 个汉字，最窄的场景按钮为 46 × 44 px。
  - 终端已确认以下命令生成三条路径。微信开发者工具待用各输出的 `page` 和 `query` 自定义编译，确认选中正确场景，日落为 14.40 秒／375 张，云流动为 12.00 秒／300 张，星空为 36.00 秒／300 张。将云流动路径的 `sceneKey` 改成 `stars`，确认可手算。普通编译后，从「使用说明」依次点三种方案，确认各自一次跳转并计算。

    ```bash
    node scripts/growth-channel-entry.cjs tutorial sunset sunset
    node scripts/growth-channel-entry.cjs tutorial clouds clouds
    node scripts/growth-channel-entry.cjs tutorial stars stars
    ```

  - iOS／Android 真机待复测教程按钮读屏、外部路径冷热启动和失效路径。先在计算器输入 17.5 分钟，热启动打开云流动入口并选择「保留编辑」，确认输入保留。再热启动打开星空入口并选择「载入」，确认计算结果与星空预设一致。首屏读屏、原生分享和三份计划按 12 月 14 日记录复测。实际渠道投放、实时日志到达、后台对账及上线后的使用数据均待验证。

- 2026-12-18 · D26。摄影社重复举办日落活动时，沿用同一入口会混淆两场来源。现在可复制同一份邀请模板，分别核对两场的到访、主动使用和投入。
  - 沿用渠道生成器和日落预设，保留原有 `photo_club/sunset_walk`。新增两场独立的 `campaign`，日报和周报均可识别。首页无改动。下列命令已分别生成入口和模板。

    ```bash
    node scripts/growth-channel-entry.cjs photo_club sunset_walk_01 sunset
    node scripts/growth-channel-entry.cjs photo_club sunset_walk_02 sunset
    ```

  - 每场复制对应的 `activityTemplate.invitation`，填社团名、日期时间和集合点，配同一输出的路径所生成的码。单独记录投放位置、起止时间和核验结果。按 D24 周报起始日填写 `activityTemplate.costRow.week_start`，每周每场一行 JSONL，素材和活动工时填分钟，直接费用填人民币分，未知留 `null`，零投入填 `0`。下次新场次需在小程序与报表两处登记新标识，避免复用已投放的码。
  - 自动验收通过。运行 `npm test`、`node --experimental-test-isolation=none --test --test-name-pattern=D26 test/app-entry.test.js test/growth-event-import.test.js`、`node --experimental-test-isolation=none --test --test-name-pattern='D17|D25|Homepage|D07|D08|D09|D10|D11|D12|D13|D14|D15|D18|D22' test/app-entry.test.js test/pages-index.test.js` 和 `git diff --check`。全量 5 个文件、D26 专项 3 项、首页及入口 46 项通过。合成样本中两场首次观测人数分别为 1 和 2，首日有效使用各 1 人。跨场回访 1 人未重复计入首访。重复事件和投入行已去重，第二场缺费用时单位费用为空，缺采集日时归因汇总为空。
  - 沿用 12 月 14 日的临时渲染和测量脚本，以内存管道传递当前检出的页面。离线 WebKit 模拟在 320／375／390 px 宽、480 px 高下各通过 20 种状态，包括默认、手动、六个预设、三份计划收起与展开。默认正文 22 个汉字，常用控件最下缘 440 px，最窄场景按钮 46 × 44 px。
  - 微信开发者工具待分别用两组 `page` 和 `query` 自定义编译。冷启应选中日落，显示 90 分、15 秒、25 fps、14.40 秒和 375 张。微信后台待核对小程序、版本和带参路径。如有支持完整路径的制码入口，分别使用两组路径并按场次标记。若参数被截断、只支持通用码或只传入单个 `scene` 值，暂停使用该码，保留待核验状态。
  - iOS／Android 真机待用空白测试存储冷扫第一场码，点「•••」→「使用方案」，改拍摄时长为 17.5 分后切后台，扫第二场码选择「载入」再使用。另走一次「保留编辑」确认 17.5 分不丢失。在微信后台按测试时间和环境核对实时日志，两条 `entry_open` 的 `currentSource` 应依次为 `photo_club/sunset_walk_01` 和 `photo_club/sunset_walk_02`，`firstSource` 保持第一场。每次主动使用的 `plan_effective_use` 应与当场 `entryId` 一致。两场首访分组需分别用此前未观测的测试身份核对。首屏读屏、分享恢复及计划重算按 12 月 14 日步骤复测。实际制码、扫码传参、日志到达、渠道投入和上线效果均未验证。

- 2026-12-19 · D27。用户反馈计算问题时容易漏写场景和版本。现在能在「使用说明」底部打开「使用反馈」，核对场景和版本后一次复制完整反馈。
  - 首页布局和操作不变。切页时仅传递预设名称或「手动输入」「未选择」，版本沿用 `APP_VERSION`。正文上限设为 200 字，空白或超限不可复制。只有点「确认复制」才写剪贴板，不自动发送。取消、离开页面或复制成功会清空草稿，失败可重试。正文不写入行为日志或本地存储。
  - 自动验收通过。运行 `npm test`、`node --experimental-test-isolation=none --test --test-name-pattern=D27 test/app-entry.test.js`、`node --experimental-test-isolation=none --test --test-name-pattern='D17|D25|Homepage|D07|D08|D09|D10|D11|D12|D13|D14|D15|D18|D22' test/app-entry.test.js test/pages-index.test.js` 和 `git diff --check`。全量 5 个文件、D27 专项 3 项和首页及入口 46 项通过。合成反馈覆盖确认、取消、空白、200／201 字、重复点击、失败重试和过期回调，核对剪贴板内容、模拟行为日志和存储。另测六场景、历史回填、重置和手动输入后的场景切换。
  - 用临时脚本将当前页面模板、样式和合成状态送入离线 WebKit 模拟。320／375／390 px 宽、480 px 高各通过 20 种首页状态和 5 种反馈状态。覆盖默认、手动、六预设、三份计划收起与展开，以及反馈收起、展开、满字数、失败和成功。默认正文 22 个汉字，常用控件最下缘 440 px，最窄场景按钮 46 × 44 px。
  - 微信开发者工具和 iOS／Android 真机待复测。先复制一段合成对照文字，点日落后切到「使用说明」底部，打开反馈并输入测试标记，点「取消」后粘贴应仍是对照文字。重开应为空，试填空白、200 和 201 个汉字，再确认复制。粘贴核对日落、v1.2.0 和正文，检查行为日志中没有测试标记。回到计算器应保留 14.40 秒和 375 张。重置后手填 17.5 分再打开反馈，应显示「手动输入」。原生键盘、剪贴板、读屏、实际日志到达及上线效果未验证。首屏、分享恢复和三份计划重算按 12 月 14 日步骤复测。
