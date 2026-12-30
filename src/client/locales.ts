/**
 * Plugin-card copy registered under the settings.qoder locale namespace.
 *
 * 参考：dingminhua/dsh-connect-workbuddy（MIT，Copyright (c) 2026 LaoDing）
 *   — `row.*` / `composer.*` 的文案键约定与中英 1:1 键对齐（`zh: Record<Key,
 *     string>` 强制双语同步）、`Translate` 类型，均来自该项目；其又承
 *     dingminhua/dsh-connect-trae（MIT）。
 * 改动（按 Qoder 现实）：
 *   1. 账号是 PAT（Personal Access Token），不是桌面端登录——没有
 *      searched-paths、没有 OAuth、没有「桌面端重新登录」文案；账号来源是
 *      settings PAT / 环境变量 / 插件保险库（vault）；
 *   2. 每日签到走 Qoder 的 campaigns 端点，CN 与国际版都已接通；卡片按区域的
 *      `checkinSupported` 决定是否渲染签到列与按钮（为 false 时整列不出现）；
 *   3. 国内版 = 通义灵码 / Qoder CN（qoder.com.cn，QD CN），国际版 = Qoder
 *      （qoder.sh，QD AI）；composer 读数是 region 标注的「QD CN」/「QD AI」。
 *
 * @module dsh-connect-qoder/client/locales
 */

export const en = {
  // 包名用构建期注入的真实值，而不是手抄 —— 改名过一次，手抄的那份就过期了。
  'row.title': 'Qoder (Lingma) credits & models',
  'row.desc': 'Use Qoder (Lingma CN / global) models in DSH and see your remaining credits; the CN and international sides are two independent providers (qoder / qoder-global), each with its own PAT and accounts — use both at the same time.',
  'row.expand': 'Expand',
  'row.collapse': 'Collapse',

  // ---- Settings page (settings.section) ----
  // The nav-rail label doubles as the DOM anchor the composer's Settings button
  // looks for (see `settings-jump.ts`), so it must equal what the shell renders
  // — which is exactly this key. Two languages are both ours, so the search
  // string cannot drift from the registered one.
  'section.label': 'Qoder',
  'section.title': 'Qoder (Lingma) accounts, credits & models',
  'row.tabCn': 'CN',
  'row.tabGlobal': 'Global',
  'row.tabHint': 'CN and Global manage accounts and models separately.',
  'row.tabSwitchHint': 'Uncheck to hide this provider\'s models. Settings are kept.',
  'row.tabSwitchAria': 'Offer the {region} provider to DSH',
  'row.tabEnableLabel': 'Enable',
  'row.tabOffNotice': 'Off — enable this region to add a PAT and restore service.',
  'row.regionEnableLabel': 'Enable {region}',
  'row.regionEnableShort': 'Enable',
  'row.regionEnabled': 'Enabled',
  'row.regionDisabled': 'Disabled',

  // ---- Card sections (accounts / models / diagnostics) ----
  // The card carries two unrelated jobs — running an account (who serves, how much
  // is left, which pool member) and editing the catalog (which models, what context
  // budget, which reasoning tier). They do not even commit the same way (an account
  // change lands on the click, a catalog change is a draft until saved), so one
  // column put the save button screens away from what it saves.
  'row.panelAccounts': 'Accounts',
  'row.panelModels': 'Models',
  'row.panelCapabilities': 'Capabilities',
  'row.panelDiag': 'Diagnostics',
  'row.panelAria': 'Card sections',
  // The section heading above the settings card on the bundle page. The Host
  // already uses h4 section titles for its own Components / Source sections.
  'row.settingsTitle': 'Settings',
  'row.diagHint': 'What this page read. Read-only.',
  'row.diagRegion': 'Region',
  'row.diagDomain': 'Upstream domain',
  'row.diagAccount': 'Serving account',
  'row.diagSource': 'Credential source',
  'row.diagCreditsAt': 'Credits read at',
  'row.diagCatalog': 'Models in the catalog',
  'row.diagEnabled': 'Enabled models',
  'row.diagPool': 'Account pool',
  'row.diagPoolOn': '{count} account(s)',
  'row.diagPoolOff': 'off',
  'row.diagFailures': 'Last failure',
  'row.diagNoFailures': 'Nothing reported.',

  // ---- PAT / account list ----
  'row.patLabel': 'PAT (Personal Access Token)',
  'row.patPlaceholder': 'pt-… paste here; empty reads the environment variable',
  'row.patHint': 'Stored locally in the plugin configuration only. Takes precedence over the environment variable.',
  'row.patEnvHint': 'You may also set the environment variable {var}',
  'row.accountsHint': 'Account serving this region (settings → env → vault).',
  'row.accountSelectLabel': 'Account in effect',
  'row.accountSelectAuto': 'Auto — settings, then env, then vault',
  'row.accountSelectAria': 'Choose which account serves this region',
  'row.accountsScanning': 'Re-reading…',
  // 首次加载的一瞬。此前这段时间渲染的是「未登录 / 请填写 PAT」的引导，
  // 而实际上账号正在飞回来的路上——用户看到的第一屏是错的（issue #77 同族）。
  'row.accountsLoading': 'Loading your accounts…',
  'row.accountSourceSettings': 'settings PAT',
  'row.accountSourceEnv': 'environment PAT',
  'row.accountSourceVault': 'vault',
  'row.accountUnnamed': 'Unnamed account',
  'row.accountRemoving': 'Removing the account…',
  'row.accountsWriteFailed': 'The account change was not saved: {message}',
  'row.selectionLostHint': 'The saved account no longer exists among the available PATs.',
  'row.selectionLostMessage': 'Saved account is gone. Pick a current one above; adding a PAT alone won\'t restore it.',

  // ---- Credential rejected ----
  'row.credentialRejectedTitle': 'Qoder refused this account\'s PAT',
  'row.credentialRejectedIntro': 'The PAT for "{accountName}" is no longer accepted by Qoder; credits and testing are unavailable.',
  'row.credentialRejectedSwitch': '"{accountName}" is available; switch to it to recover.',
  'row.credentialRejectedSwitchAction': 'Switch to "{accountName}"',
  'row.credentialRejectedRelogin': 'No other account exists to switch to. Add a valid PAT for this region.',
  'row.credentialRejectedChoose': 'Other accounts also failed validation; switch to one or add a new PAT.',

  // ---- Transfer ----
  'row.transferTitle': 'Export / import accounts',
  'row.transferHint': 'Move accounts as a JSON file. Keep it private.',
  'row.transferExport': 'Export accounts',
  'row.transferExporting': 'Exporting…',
  'row.transferExportPick': 'Choose the accounts to export ({total} available):',
  'row.transferExportConfirm': 'Export {count} account(s)',
  'row.transferExported': 'Exported {count} account(s) to {fileName}.',
  'row.transferImport': 'Import accounts',
  'row.transferImporting': 'Importing…',
  'row.transferPreviewing': 'Reading the file…',
  'row.transferPreviewTotal': '{total} account(s) in the file — untick what should stay out. Accounts already stored here are overwritten by the import.',
  'row.transferImportConfirm': 'Import {count} account(s)',
  'row.transferImported': 'Imported {imported} account(s); {skipped} skipped (no token, or belongs to the other region).',
  'row.transferEntryUnknown': 'unknown account',
  'row.transferNoToken': 'no token in this record',
  'row.transferCancel': 'Cancel',
  'row.transferError': 'Transfer failed: {message}',

  // ---- Add PAT ----
  'row.addAccountTitle': 'Add a PAT',
  'row.addAccountStart': 'Add PAT',
  'row.addAccountPlaceholder': 'Paste a Qoder PAT (pt-…) here',
  'row.addAccountNameHint': 'Optional name (auto-filled when verified)',
  /**
   * 「PAT 从哪来」的就地说明。放在「添加 PAT」这一行上，而不是只靠对话框里
   * 那个文档链接 —— 用户看到这个入口的瞬间，最想知道的正是「去哪弄一个令牌」。
   * 域名逐区域不同（国内 qoder.com.cn / 国际 qoder.com），所以写成参数。
   */
  'row.addAccountPatHint': 'Sign in at {domain} → Service integrations → New token (the other region uses a different domain)',
  'row.addAccountValidating': 'Validating…',
  'row.addAccountDone': 'Added “{accountName}”. It now serves this region.',
  'row.addAccountError': 'Could not add this PAT: {message}',
  'row.addAccountInvalid': 'This does not look like a PAT (expected pt-…).',
  'row.addAccountTouchedOnce': 'Validate the token against the region gateway; the account appears above when it is accepted.',
  'row.addAccountDialogClose': 'Close',

  // ---- Shared busy veil ----
  'row.veilHintList': 'The list refreshes as soon as this finishes.',
  'row.addAccountSyncing': 'Adding the account…',

  // ---- Credits ----
  'row.creditsError': 'Credit query unavailable: {message}',
  'row.usageTitle': 'Credits',
  'row.usageUnavailable': 'Credits unavailable (no PAT added, or Qoder did not respond).',
  // ---- Campaigns (活动) ----
  'row.campaignsTitle': 'Campaigns',
  'row.campaignsEmpty': 'No active campaigns right now.',
  'row.campaignsClaimableCount': '{count} to claim',
  'row.campaignsCount': '{count} activities',
  'row.campaignsUnavailableShort': 'Unavailable',
  'row.campaignsNoCredentialShort': 'Add a PAT to load',
  'row.campaignsLoading': 'Loading campaigns…',
  'row.campaignsError': 'Campaigns unavailable: {message}',
  'row.campaignsNoCredential': 'No credential configured — add a PAT in the account pool to load campaigns.',
  'row.campaignUntitled': 'Untitled campaign',
  'row.campaignDetails': 'View details',
  'row.campaignClaimable': 'Claimable',
  'row.campaignClaimed': 'Claimed',
  'row.usageBucketBase': 'Base quota',
  'row.usageBucketAddon': 'Add-on quota',
  'row.usageBucketOrg': 'Org quota',
  'row.usageUsed': 'used',
  'row.usageTotal': 'total',
  'row.usageExpiresAt': 'expires {at}',
  'row.usageExpired': 'expired',
  'row.refreshUsage': 'Refresh credits',
  'row.refreshingUsage': 'Refreshing credits…',

  // ---- Models ----
  'row.modelsTitle': 'Models',
  'row.modelsSummary': '{count} enabled',
  'row.modelsDirty': 'unsaved changes',
  'row.modelsRefresh': 'Refresh from Qoder',
  'row.modelsRefreshing': 'Refreshing models…',
  'row.discard': 'Discard changes',
  'row.save': 'Save',
  'row.saving': 'Saving…',
  'row.saveError': 'Save failed: {message}',
  'row.saveContentionHint': ' (The file is locked and your edits are still here; close the program holding it and retry.)',
  'row.modelContext': 'Maximum context {context}',
  'row.contextBudget': 'Context',
  'row.modelOutput': 'Max output per reply {output}',
  'row.modelReasoningLabel': 'Reasoning',
  // The single thinking dropdown: `off` replaces the old standalone
  // "Can disable thinking" checkbox as one of the selectable levels.
  'row.modelReasoningOff': 'Off',
  'row.modelReasoningFollowUpstream': 'Upstream default',
  'row.modelReasoningFollowUpstreamNamed': '{effort} (upstream default)',

  'row.modelMultimodal': 'Multimodal',
  'row.modelFree': 'Free',
  // 「免费」徽标的悬停：上游对这个徽标只给一个 `is_free` 布尔量，没有 description /
  // 时段 / 链接可引用，所以这句是插件自己写的解释。判据仍是上游的（倍率 0），
  // 没有替上游承诺任何它没说过的事。
  'row.modelFreeHint': 'Zero multiplier — no credits',
  // 「错峰」徽标在窗口外灰显时的悬停前缀：{start} 是上游声明的起点（如 22:00），
  // 用来说清「还没到点」，与实心状态下的「正在打折」区分开。
  'row.promoPending': 'Not active yet — starts at {start}',
  // issue #41：显示倍率被活动改写时，倍率标签的悬停补一句「基准价」，免得用户
  // 拿活动实际价去和别处对账以为出错。{base} 是从不参与计费的 price_factor。
  'row.ratePromoHint': 'Promotional rate — base rate is x{base}',
  'row.modelImage': 'Image',
  'row.modelImageText': 'This model is documented as text-only — it does not accept image input',
  'row.modelImageUnverified': 'Native multimodal support is not verified for this model; leave it off unless you know it accepts images',
  'row.modelOff': 'Can disable thinking',
  'row.modelOffHint': 'Offer the off thinking level',
  'row.modelFallback': 'Built-in catalog (upstream unreachable)',
  // 负载档位（上游 model/list 的 status），照 workbuddy 的 busy 图标五档；
  // 悬停是这五个词，图标颜色与档位一一对应。
  'row.loadIdle': 'Idle',
  'row.loadNormal': 'Normal',
  'row.loadBusy': 'Slightly congested',
  'row.loadCongested': 'Extremely congested',
  'row.loadUnavailable': 'Unavailable',
  'row.modelNoProbe': 'Test',
  'row.modelUnknown': 'Unknown',
  'row.modelCapabilityPending': 'Only capabilities advertised by Qoder are shown.',
  'row.probe': 'Test',
  'row.probing': 'Testing…',
  'row.probeHint': 'Send one real request to test this model; uses a little credit.',
  'row.probeOk': '✓ Usable',
  'row.probeOkMs': '✓ Usable ({ms})',
  'row.probeRateLimitedUnknown': '✗ Rate limited · recovery time unknown',
  'row.probeRateLimitedAt': '✗ Rate limited · recovers {at}',
  // "Usage limit reached" rather than "Not enough credits": this bucket carries
  // the whole quota family (official codes 110 daily limit / 113 quota exhausted
  // / 115-119 credits / 122 billing group). The account measured for 110 still
  // had **500 credits** and `isQuotaExceeded: false` — "not enough credits"
  // would be a second self-contradicting sentence.
  'row.probeOutOfCreditUnknown': '✗ Usage limit reached · recovery time unknown',
  'row.probeOutOfCreditAt': '✗ Usage limit reached · recovers {at}',
  'row.probeCredentialRejected': '✗ PAT invalid — replace the PAT or switch accounts',
  'row.probePolicyRejected': '✗ Blocked by content policy — replacing the PAT will not help',
  'row.probeNotFound': '✗ The upstream does not know this model',
  // Queued is NOT "could not be reached" (issue #26): the upstream said the
  // service is fine and that this model sits in a queue. Say the wait and the
  // queue length; the account is not broken.
  'row.probeQueuedUnknown': '✗ Queued · recovery time unknown',
  'row.probeQueuedAt': '✗ Queued · recovers {at}',
  'row.probeQueuedCount': '{count} ahead in the queue',
  'row.probeUnavailable': '✗ Qoder did not respond',
  'row.probeFailed': '✗ Test failed',
  'row.probeFailedStatus': '✗ Test failed (HTTP {status})',
  'row.probeError': 'Could not run the test: {message}',
  'row.cheer': 'Star on GitHub',
  'row.docsHint': 'How to create a PAT?',

  // ---- Account pool ----
  'row.poolTitle': 'Accounts',
  'row.poolNoCandidate': 'No account in this pool can be used right now.',
  // "Usage limit reached" rather than "out of credits", matching the
  // poolExcludedOutOfCredit chip: this bucket covers the whole quota family
  // (incl. official code 110, the daily limit), and the account measured for it
  // still had 500 credits — two different words in one sentence would collide.
  'row.poolNoCandidateHint': 'Rate-limited, at limit, queued, or rejected. Most recover automatically; rejected PATs need a new token.',
  'row.poolEmptyHint': 'No accounts yet. Add one with "Add PAT" or "Import accounts".',
  // 「勾选的」而不是「所有」：两个按钮只走勾选进池的成员，表格里未勾选的行
  // 就摆在旁边——「所有账号」会被读成「我登录过的每一个账号」，与禁用条件
  // （一个都没勾就置灰）和成员区那句「只有勾选的账号参与轮换」都对不上。
  'row.poolTestAll': 'Test selected',
  'row.poolCheckinAll': 'Check in selected',
  'row.poolCheckingIn': 'Claiming…',
  'row.poolLogCheckinStart': 'Claiming daily credits for {count} account(s)',
  'row.poolLogCheckinClaimed': '{accountName}: claimed',
  'row.poolLogCheckinClaimedAmount': '{accountName}: claimed {credit} credits',
  'row.poolLogCheckinAlready': '{accountName}: already claimed today',
  'row.poolLogCheckinFailed': '{accountName}: failed — {message}',
  'row.poolLogCheckinDone': 'Check-in finished',
  'row.poolTesting': 'Testing…',
  'row.poolBusyHint': 'Testing accounts one by one…',
  'row.poolTargetAuto': 'Auto',
  'row.poolTargetFree': 'Auto-picked free model: {model}',
  'row.poolTargetPreferred': 'Your chosen model: {model}',
  'row.poolTargetCurrentPreferred': 'Current: {model} (your choice).',
  'row.poolTargetCurrentFree': 'Current: {model} (auto-picked free model).',
  'row.poolTargetNone': 'No zero-multiplier model to test with in this region.',
  'row.poolRank': 'Priority #{rank}',
  'row.poolRankAuto': 'Auto-ranked',
  'row.poolRankHint': 'Available accounts higher in the list are preferred.',
  'row.poolRankExcluded': 'Position #{rank} · not in use',
  'row.poolRankExcludedHint': 'Unavailable now; resumes at this position once recovered.',
  'row.poolRankAutoHint': 'Unsorted: expiring credits first, then balance. Use ↑/↓ to set order (expiring credits still take priority).',
  'row.poolMoveUp': 'Move up',
  'row.poolMoveDown': 'Move down',
  'row.poolMoveAria': 'Change the order of {accountName}',
  'row.poolTargetNoneHint': 'No free model is listed yet. Refresh Models or pick a target manually.',
  'row.poolTargetStale': 'The target model you saved is no longer offered: {model}',
  'row.poolTargetStaleHint': 'Target model is gone from the catalog. Pick another or use Auto.',
  'row.poolTargetStaleClear': 'Switch back to automatic',
  'row.poolTargetStaleShort': 'target model unavailable',
  'row.poolTargetNoneShort': 'no free model',
  'row.poolColumnAccount': 'Account',
  'row.poolColumnCredits': 'Credits',
  'row.poolColumnProbe': 'Status',
  'row.poolColumnCheckin': 'Check-in',
  'row.poolColumnActions': 'Actions',
  'row.poolCheckedIn': 'Checked in',
  'row.poolCheckedInToday': 'Checked in today',
  'row.poolCheckinAvailable': 'Claimable',
  'row.poolNotCheckedIn': 'Not checked in',
  'row.poolCheckinUnknown': '—',
  'row.poolCheckinNoActivity': 'No activity',
  'row.poolCheckinFailed': 'Check-in failed',
  // Before today's 10:00 (UTC+8) window opens, every row reads `Claimable at HH:mm`
  // from the UPSTREAM's `endAt` — no ticking countdown, no local guess. Once open,
  // claimed rows read `Checked in today` and unclaimed rows `Claimable`.
  'row.poolCheckinNext': 'Claimable at {time}',
  'row.poolCheckinNextHint': 'Next check-in opens at this time; claim again then.',
  // Once the window opens, do not repeat "Checked in": that was the PREVIOUS
  // window, and "Checked in · claimable now" contradicts itself.
  'row.poolCheckinDue': 'Claimable now',
  'row.poolCheckinDueHint': 'A new check-in round is open; claim now.',
  'row.poolNeverTested': 'Untested',
  'row.poolTestedAt': 'Tested {at}',
  'row.poolExcludedRateLimited': 'Rate limited',
  // Same reason as `probeOutOfCredit*`: this bucket covers the whole quota
  // family, and the account measured for code 110 still had 500 credits —
  // "Out of credits" would contradict the credits number on the very same row.
  'row.poolExcludedOutOfCredit': 'Usage limit reached',
  'row.poolExcludedRejected': 'Rejected',
  'row.poolExcludedQueued': 'Queued',
  'row.poolExcludedUnusable': 'Unusable',
  'row.poolRetryUnknown': 'recovery time unknown',
  // 兜底节奏那一档（issue #32）：上游与快照都没给时刻，池子在按自己的节奏重试。
  // 说「节奏」而不是「恢复时刻」——后者是上游的事实，我们手里没有。
  'row.poolRetryFallback': 'Retrying automatically about every 30 min',
  // 原因行尾的解禁提示：「Rate limited · unblocks in about 12 min」。
  // 用相对时长而不是绝对时刻 —— 读者要的是「还要等多久」。
  'row.unlockSuffix': '{when} available',
  // 这个时刻不是上游在这条失败里说的，而是按签到快照的当日额度窗口推的
  // （issue #32）—— 必须与上一句分开，否则读者会把推算当成上游的承诺。
  'row.unlockSuffixWindow': '{when} available (estimated from today\'s quota window)',
  'row.remainingImminent': 'any moment now',
  'row.remainingMinutes': 'in about {count} min',
  'row.remainingHours': 'in about {count} h',
  'row.remainingDays': 'in about {count} d',
  'row.poolProbeJustNow': 'just now',
  'row.poolProbeMinutesAgo': '{count} min ago',
  'row.poolProbeHoursAgo': '{count} h ago',
  'row.poolProbeDaysAgo': '{count} d ago',
  'row.poolProbeTooltip': '{source} {age}',
  'row.poolProbeSourceTest': 'manual test',
  'row.poolProbeSourceLive': 'auto-checked during chat',
  'row.poolProbeSourceUnknown': 'unknown source',
  'row.poolProbeReason': 'Reason: {message}',
  'row.poolProbeOtherModel': 'tested on {model}',
  'row.poolProbeOtherModelHint': 'This result is about a different model — it says nothing about the currently selected one. Qoder rate-limits per model, so the same account can be fine on one and throttled on another.',
  'row.poolEnabled': 'Enable the account pool',
  'row.poolEnabledHint': 'On: automatic failover. Off: use the selected account only.',
  'row.poolModeAuto': 'Auto switch',
  'row.poolModeManual': 'you pick',
  'row.poolAccountActions': 'Account actions',
  'row.poolAutoCheckin': 'Check in automatically each day',
  'row.poolAutoRunTitle': 'Automatic operation',
  // 与「启用账号池」那句 hint 同长度（一行）。它要回答的三件事：做什么、为什么
  // 不会多领、不做会怎样；剩下的细节（退避阶梯、窗口边界）在 README 里，
  // 不铺在卡片上——这一页已经被删过好几段「读起来像开发注释」的说明了。
  'row.poolAutoCheckinHint': 'On: daily automatic check-in. Off: manual check-in only.',
  'row.poolAutoCheckinToday': 'Today: {done} of {total} checked in',
  'row.poolAutoCheckinDone': 'Today: all {total} checked in',
  'row.poolAutoCheckinPending': '{count} still to retry',
  'row.poolAutoCheckinFailed': 'Last failed: {message}',
  'row.poolAutoCheckinLastResult': 'Last result: {message}',
  'row.poolManualAccountLabel': 'Which account to use',
  'row.poolManualAccountNone': 'No account in effect',
  'row.poolTargetLabel': 'Test model (shared by all accounts)',
  'row.poolTargetHint': 'All accounts use one test model; "Auto" picks a free model.',
  'row.poolTargetAutoOption': 'Auto (free model)',
  'row.poolTargetStaleOption': 'Saved target no longer offered: {model}',
  'row.poolProbeSizeLabel': 'Test text size',
  'row.poolProbeSizeHint': 'Larger text is more accurate but uses more credits.',
  'row.poolProbeSizeDefault': 'Default (25K)',
  'row.poolProbeSizeOption': '{tokens}K tokens',
  'row.poolSaved': 'Save',
  'row.poolSaving': 'Saving…',
  'row.poolSaveFailed': 'Could not save: {message}',
  'row.poolSavedStaleRefresh': 'Saved, but the panel could not re-read it. The value is stored; the next refresh will show it.',
  'row.poolDiscard': 'Discard changes',
  'row.poolDirty': '● Unsaved changes',
  'row.poolLogTitle': 'Activity',
  'row.poolLogCount': '{count} entries',
  'row.poolAdvancedTitle': 'Test options',
  'row.poolAdvancedSummary': 'Model and test text size',
  'row.poolLogClear': 'Clear',
  'row.poolLogEmpty': 'Nothing yet. Tests and account switches are recorded here.',
  'row.poolLogTestStart': 'Testing {count} account(s) against {model}',
  'row.poolLogTestRow': '{accountName}: {outcome}',
  'row.poolLogTestDone': 'Test finished; the pool was re-ranked',
  'row.poolLogTestRowMalformed': '{accountName}: the host returned no result for this account',
  'row.poolLogBatchFailed': 'Batch failed — nothing ran: {message}',
  // 「Host 没回这一行」与「没有任何账号被真测过」是两件事（issue #33）。
  // 前者说这一行怎么了，后者说整批为什么一行都没有 —— 后者过去被套上
  // 「本区域没有免费模型」，于是用户去翻模型目录，而实际可能只是成员都没有
  // 可用的 PAT（幽灵 id 被跳过）。
  'row.poolLogTestNoneRan': 'Nothing was tested: no checked account in this pool has a usable PAT right now.',
  'row.poolMembersTitle': 'Account list',
  'row.poolMembersHint': 'Only ticked accounts take part in automatic switching, check-in and testing.',
  'row.poolSelectAll': 'Select all',
  'row.poolSelectNone': 'Clear all',
  'row.poolSelectedCount': '{count} of {total} selected',
  'row.poolCreditsDetailTitle': 'Credits breakdown · {accountName}',
  'row.poolCreditsDetailAria': 'Credits breakdown for {accountName}',
  'row.poolCreditsDetailClose': 'Close',
  'row.poolCreditsDetailTotal': 'Balance: {count}',
  'row.poolCreditsDetailExpires': 'Expires {time}',
  'row.poolNoneSelectedHint': 'Check an account to enable check-in and testing.',
  'row.poolSelectAria': 'Include {accountName} in this region\'s account pool',
  'row.poolCurrentBadge': 'In use',
  'row.poolCurrentHeader': 'In use: {account}',
  'row.poolCurrentHeaderFailover': 'In use: {account} (taking over for the benched selection)',
  'row.poolCurrentBadgeFailover': 'Takeover',
  'row.poolCurrentHintFailover': 'Selected account is unavailable. Requests try it first, then this account takes over on failure.',
  'row.poolCurrentHintSelected': 'This account is the region\'s explicit selection, so requests go straight to it.',
  'row.poolSelectAsCurrentHint': 'Click to use {accountName} for requests',
  'row.poolCurrentHeaderUnavailable': 'No account usable right now',
  'row.poolCurrentHintUnavailable': 'All accounts are unavailable; requests will fail until one recovers.',
  'row.poolNotMember': 'Not in pool',
  'row.poolServingOutside': '"{account}" is serving but not in the account list; it is excluded from automatic switching, check-in and testing.',
  'row.poolUnsavedMembers': 'Selection changed — save to apply',
  'row.poolRowTest': 'Test',
  'row.poolRowDelete': 'Delete',
  'row.poolRowDeleteHint': 'Deleting also erases the stored PAT. To exclude it from rotation only, untick and save.',
  'row.poolRowDeleteAria': 'Delete the account {accountName}',
  'row.poolDeleteConfirm': 'Permanently delete {accountName} and its PAT? This cannot be undone.',
  'row.poolDeleteConfirmAria': 'Confirm deleting {accountName}',
  'row.poolDeleteConfirmYes': 'Delete for good',
  'row.poolDeleteCancel': 'Keep it',
  'row.poolRowDeleting': 'Deleting the account…',
  'row.poolRowRemoved': '{accountName}: deleted, along with its stored PAT.',
  'row.poolErrNotDeletable': 'This PAT was added in app settings or via an environment variable; delete it there.',
  'row.poolErrUnavailable': 'Account pool API unavailable. Restart the app; reinstall the plugin if it persists.',
  'row.poolErrFailed': 'The batch failed on the host side: {message}',
  'row.poolErrHttp': 'Request refused (HTTP {status}). Check that the plugin is up to date and retry.',
  'row.poolErrNoMembers': 'Tick at least one account and save.',
  'row.poolErrNoLiveMembers': 'No ticked account has a usable PAT; replace a PAT or tick another account.',
  'row.poolErrNoFreeModel': 'No free model is available in this region; refresh the catalog or choose a target model.',
  'row.poolErrNoCheckin': 'This region has no daily check-in — the action is not offered here.',
  'row.poolErrStaleModel': 'The target model is no longer offered by this region. Pick another, or switch back to automatic.',
  // A 405 whose body was empty or unparseable did NOT come from this plugin: it
  // is the Host's HTTP layer answering for a route that was never registered —
  // i.e. a Host process still running older code. The fix is to restart DSH,
  // NOT to reinstall/upgrade this plugin. (Mirrors workbuddy fix for issue #86,
  // which otherwise told the user "confirm the plugin is up to date" while the
  // plugin was already current.)
  'row.poolErrRouteMissing': 'This app build does not support the batch API. Restart the app; do not reinstall or upgrade the plugin.',
  'row.requestFailed': 'Request failed',
  'row.requestFailedHint': 'Refresh failed — showing the last loaded data: {message}',

  // ---- Composer credits ----
  'row.showCreditsCn': 'Show QD CN credits in the composer',
  'row.showCreditsGlobal': 'Show QD AI credits in the composer',
  'row.showCreditsCnHint': 'Composer readout for CN models. Click for balances; refreshes every 5 min.',
  'row.showCreditsGlobalHint': 'Composer readout for global models. Click for balances; refreshes every 5 min.',
  // ---- Campaign feed visibility ----
  'row.showCampaigns': 'Show campaigns',
  'row.showCampaignsHint': 'Show campaigns above the tabs, read-only; check-in stays in the account pool.',
  'row.showCreditsCnDesc': 'Composer: QD CN · balance (CN models only).',
  'row.showCreditsGlobalDesc': 'Composer: QD AI · plan (global models only).',
  'row.creditPositionLabel': 'Position',
  'row.creditPositionAria': 'Credit readout position for {region}',
  'row.creditPositionComposer': 'In the composer toolbar',
  'row.creditPositionStats': 'Below the composer',
  'row.creditPositionHint': 'Where the readout sits. Use Below composer if another plugin occupies the toolbar.',
  'row.sidebarPanelLabel': 'Show Qoder in the sidebar',
  'row.sidebarPanelHint': 'Add a full-page Qoder row to the sidebar. Applies on click; no Save.',
  'row.sidebarPanelFailed': 'Could not change the sidebar setting: {message}',
  'row.pollMinutesLabel': 'Auto-refresh upstream',
  'row.pollMinutesHint': 'Usage refresh interval, minutes. Applies immediately to both regions.',
  'row.pollMinutesAria': 'Upstream auto-refresh interval',
  'row.pollMinutesOption': 'Every {minutes} min',
  'row.pollMinutesFailed': 'Could not change the refresh interval: {message}',
  // 负载图标的独立刷新间隔（与积分轮询分开，0 = 仅启动/手动刷新）。
  'row.loadRefreshLabel': 'Model load refresh',
  'row.loadRefreshHint': 'Refresh interval for the model load badge, separate from credit refresh.',
  'row.loadRefreshAria': 'Model load refresh interval',
  'row.loadRefreshOption': 'Every {seconds} s',
  'row.loadRefreshOff': 'Manual only',
  'row.loadRefreshFailed': 'Could not change the load refresh interval: {message}',
  'nav.panel': 'Qoder',
  'nav.back': 'Back to conversation',
  'row.quotaExhaustedTitle': 'Upstream reported quota exhausted',
  'row.quotaExhaustedDetail': 'Last seen at {time} (error code {code}). Per-account details are in the account pool; when the pool is off, only here.',
  'composer.pointsCn': 'QD CN',
  'composer.pointsGlobal': 'QD AI',
  'composer.panelTitleCn': 'QD CN credits',
  'composer.panelTitleGlobal': 'QD AI credits',
  'composer.account': 'Account',
  // 专属积分包那一列（issue #38）。**表头用上游自己的话**：上游
  // `displayLabels[].valueI18n` 已经给了 zh-CN / en-US 两种原文（「SOTA 专属积分」
  // /「SOTA Exclusive Credits」），那一列的表头就取它，所以这里只是一条**兜底**
  // ——上游哪天没有下发标题时，面板仍要有一个能读的表头，而不是空白的 th。
  'composer.dedicated': 'SOTA',
  // 悬停：说清这一列是什么、钱花在哪、什么时候到期。上游的描述自己带一句
  // （「在模型选择器中选择 Sonus 时优先抵扣该积分」），有它就用它，这句兜底。
  'composer.dedicatedHint': 'Exclusive credits, used first with their bound model; not included in the "Credits" column.',
  'composer.dedicatedExpires': 'Expires {time}',
  // issue #43：多个包的用途不同、不能互换，主列只显示主包余额 + +N。
  // 悬停这一行只说「共几个包」，不再带合计数字 —— 合计不对应任何能花出去的额度。
  'composer.dedicatedMultiple': '{count} exclusive packages (see each balance below)',
  'composer.credits': 'Credits',
  'composer.switchTo': 'Switch to {account}',
  'composer.noAccounts': 'No account in this region',
  'composer.signedOut': 'Not signed in',
  'composer.openSettings': 'Settings',
  'composer.openSettingsHint': 'Open Qoder in the left-sidebar Plugins page (account pool, model catalog, diagnostics)',
  // The header's REFRESH control (left of settings). Named for what the reader
  // gets — this table brought up to date — rather than for the mechanism, which
  // is a probe batch. The hint has to say the mechanism out loud, because
  // "refresh" implies a free re-read and this one spends credits and takes a
  // while: a control that surprises you with a bill is worse than one with a
  // longer label.
  'composer.refresh': 'Refresh',
  'composer.refreshing': 'Refreshing…',
  'composer.refreshHint': 'Probes each account in this region (~1 min, uses a small amount of credits).',
  // NOT `composer.refreshFailed` (below): that one is the credits read. Two
  // lines both saying "refresh failed" leave the reader unable to tell which
  // refresh broke.
  'composer.refreshAccountsFailed': 'Could not refresh the account status',
  'composer.refreshFailed': 'Could not refresh credits',
  'composer.lastRefresh': 'Last refreshed',
  'composer.dataStale': 'not updated',
  // 第二行的「当前选用」提示：能用的号本来就是绿点，哪一个是它靠这行字说。
  'composer.currentPick': 'In use',
  // 胶囊悬停：这个数字是**哪个号**的。池接管时胶囊与「选中」不是同一个号，
  // 不说清就会读成「我还有 773」而面板说在用 100 的那个（issue 截图的同款困惑）。
  'composer.billingAccount': 'Balance of the account billing right now: {name}',
  'composer.panelTitle': 'Qoder credits',
  // 机器读的一条：卡片用它问「宿主现在按哪种语言渲染」，好去上游的中英文案里挑
  // 对的那一条（见 `promo-badge.ts` 的 `hostLanguage`）。人不会看到它。
  'promo.locale': 'en',
} as const

export type QoderSettingsKey = keyof typeof en

export const zh: Record<QoderSettingsKey, string> = {
  'row.title': '接入使用 Qoder（通义灵码）积分与模型',
  'row.desc': '在 DSH 中使用 Qoder（通义灵码 国内/国际）模型并随时查看剩余积分；国内版与国际版是两个独立供应商（qoder / qoder-global），各有自己的 PAT 与账号，可同时使用。',
  'row.expand': '展开',
  'row.collapse': '收起',

  // ---- 设置页（settings.section）----
  // 导航标签同时是 composer 那颗「设置」按钮在 DOM 里要找的锚点
  // （见 `settings-jump.ts`）：外壳渲染的就是这个键的值，而两个语种都在本仓库里，
  // 所以「找的」与「注册的」不可能漂移。
  'section.label': 'Qoder',
  'section.title': 'Qoder（通义灵码）账号、积分与模型',
  'row.tabCn': '国内版',
  'row.tabGlobal': '国际版',
  'row.tabHint': '国内版和国际版独立管理账号与模型。',
  'row.tabSwitchHint': '取消勾选即隐藏该供应商的模型，设置会保留。',
  'row.tabSwitchAria': '是否向 DSH 提供{region}供应商',
  'row.tabEnableLabel': '启用',
  'row.tabOffNotice': '未启用，模型不再提供；启用后可添加 PAT 并恢复服务。',
  'row.regionEnableLabel': '启用{region}',
  'row.regionEnableShort': '启用',
  'row.regionEnabled': '已启用',
  'row.regionDisabled': '未启用',

  // ---- 卡片分栏（账号 / 模型 / 诊断） ----
  // 卡片上并着两件互不相干的事：运维账号（谁在服务、剩多少、池里哪几个）与编辑
  // 目录（勾哪些模型、上下文预算、思考档位）。它们连提交语义都不同——账号改动
  // 点一下即生效，目录改动是草稿、要点保存——所以排成一列时，保存按钮离它保存
  // 的东西隔着好几屏。
  'row.panelAccounts': '账号',
  'row.panelModels': '模型',
  'row.panelCapabilities': '能力',
  'row.panelDiag': '诊断',
  'row.panelAria': '卡片分区',
  'row.settingsTitle': '设置',
  'row.diagHint': '本页实际读到的数据，只读。',
  'row.diagRegion': '区域',
  'row.diagDomain': '上游域名',
  'row.diagAccount': '当前服务账号',
  'row.diagSource': '凭据来源',
  'row.diagCreditsAt': '积分读取于',
  'row.diagCatalog': '目录中的模型',
  'row.diagEnabled': '已启用的模型',
  'row.diagPool': '账号池',
  'row.diagPoolOn': '{count} 个账号',
  'row.diagPoolOff': '关闭',
  'row.diagFailures': '最近一次失败',
  'row.diagNoFailures': '没有报错。',

  // ---- PAT / 账号列表 ----
  'row.patLabel': 'PAT（Personal Access Token）',
  'row.patPlaceholder': 'pt-… 粘贴到这里；留空则读环境变量',
  'row.patHint': '只在本地保存到插件配置。优先于环境变量。',
  'row.patEnvHint': '也可设置环境变量 {var}',
  'row.accountsHint': '本区域生效账号（设置 → 环境变量 → 保险库）。',
  'row.accountSelectLabel': '生效账号',
  'row.accountSelectAuto': '自动 —— 设置 → 环境变量 → 保险库',
  'row.accountSelectAria': '选择哪个账号服务本区域',
  'row.accountsScanning': '正在读取…',
  'row.accountsLoading': '正在加载账号…',
  'row.accountSourceSettings': '设置 PAT',
  'row.accountSourceEnv': '环境变量 PAT',
  'row.accountSourceVault': '保险库',
  'row.accountUnnamed': '未命名账号',
  'row.accountRemoving': '正在删除账号…',
  'row.accountsWriteFailed': '账号改动未保存：{message}',
  'row.selectionLostHint': '已保存的账号已不在可用的 PAT 之中。',
  'row.selectionLostMessage': '已保存账号不存在，请在上方重选；只加 PAT 不会恢复。',

  // ---- 凭据被拒 ----
  'row.credentialRejectedTitle': 'Qoder 拒绝了这个账号的 PAT',
  'row.credentialRejectedIntro': '「{accountName}」的 PAT 已失效，积分与测试不可用。',
  'row.credentialRejectedSwitch': '「{accountName}」可用，切换过去即可恢复。',
  'row.credentialRejectedSwitchAction': '切换到「{accountName}」',
  'row.credentialRejectedRelogin': '本区域没有其他可切换的账号。请为本区域添加一个有效的 PAT。',
  'row.credentialRejectedChoose': '其他账号也未通过校验，可切换试用或添加新 PAT。',

  // ---- 导出 / 导入 ----
  'row.transferTitle': '导出 / 导入账号',
  'row.transferHint': '用 JSON 文件迁移账号，请妥善保管。',
  'row.transferExport': '导出账号',
  'row.transferExporting': '正在导出…',
  'row.transferExportPick': '选择要导出的账号（共 {total} 个）：',
  'row.transferExportConfirm': '导出 {count} 个账号',
  'row.transferExported': '已导出 {count} 个账号到 {fileName}。',
  'row.transferImport': '导入账号',
  'row.transferImporting': '正在导入…',
  'row.transferPreviewing': '正在读取文件…',
  'row.transferPreviewTotal': '文件中共 {total} 个账号——不需要的请取消勾选。导入会覆盖这里已存储的同名账号。',
  'row.transferImportConfirm': '导入 {count} 个账号',
  'row.transferImported': '已导入 {imported} 个账号；跳过 {skipped} 个（缺 token，或属于另一个区域）。',
  'row.transferEntryUnknown': '未知账号',
  'row.transferNoToken': '此记录没有 token',
  'row.transferCancel': '取消',
  'row.transferError': '传输失败：{message}',

  // ---- 添加 PAT ----
  'row.addAccountTitle': '添加一个 PAT',
  'row.addAccountStart': '添加 PAT',
  'row.addAccountPlaceholder': '在此粘贴一个 Qoder PAT（pt-…）',
  'row.addAccountNameHint': '可选名称（验证 token 后自动获取）',
  'row.addAccountPatHint': '登录网页 {domain} → 服务集成 → 新建令牌（另一个区域域名不同）',
  'row.addAccountValidating': '正在验证…',
  'row.addAccountDone': '已添加「{accountName}」，它现在为这个区域服务。',
  'row.addAccountError': '无法添加此 PAT：{message}',
  'row.addAccountInvalid': '这不是 PAT 的格式（期望 pt-…）。',
  'row.addAccountTouchedOnce': '会用区域网关验证该 token，通过后账号会出现在上方。',
  'row.addAccountDialogClose': '关闭',

  // ---- 共用缓冲遮罩 ----
  'row.veilHintList': '完成后列表会立即刷新。',
  'row.addAccountSyncing': '正在添加账号…',

  // ---- 积分 ----
  'row.creditsError': '积分查询失败：{message}',
  'row.usageTitle': '额度',
  'row.usageUnavailable': '额度暂不可用（未添加 PAT，或 Qoder 未响应）。',
  // ---- 活动 ----
  'row.campaignsTitle': '活动',
  'row.campaignsEmpty': '当前没有活动。',
  'row.campaignsClaimableCount': '{count} 项可领取',
  'row.campaignsCount': '{count} 项',
  'row.campaignsUnavailableShort': '暂不可用',
  'row.campaignsNoCredentialShort': '添加 PAT 后加载',
  'row.campaignsLoading': '正在加载活动…',
  'row.campaignsError': '活动信息暂不可用：{message}',
  'row.campaignsNoCredential': '尚未配置凭据——请在账号池添加一个 PAT 后即可加载活动。',
  'row.campaignUntitled': '未命名活动',
  'row.campaignDetails': '查看详情',
  'row.campaignClaimable': '可领取',
  'row.campaignClaimed': '已领取',
  'row.usageBucketBase': '基础额度',
  'row.usageBucketAddon': '附加额度',
  'row.usageBucketOrg': '组织额度',
  'row.usageUsed': '已用',
  'row.usageTotal': '总量',
  'row.usageExpiresAt': '{at} 到期',
  'row.usageExpired': '已到期',
  'row.refreshUsage': '刷新额度',
  'row.refreshingUsage': '正在刷新额度…',

  // ---- 模型 ----
  'row.modelsTitle': '模型',
  'row.modelsSummary': '已启用 {count} 个',
  'row.modelsDirty': '有未保存的修改',
  'row.modelsRefresh': '从 Qoder 刷新',
  'row.modelsRefreshing': '正在刷新模型…',
  'row.discard': '放弃修改',
  'row.save': '保存',
  'row.saving': '保存中…',
  'row.saveError': '保存失败：{message}',
  'row.saveContentionHint': '（文件被占用，改动仍在；关闭占用程序后重试。）',
  'row.modelContext': '最大上下文 {context}',
  'row.contextBudget': '上下文',
  'row.modelOutput': '单次最大输出 {output}',
  'row.modelReasoningLabel': '思考强度',
  'row.modelReasoningOff': '关闭思考',
  'row.modelReasoningFollowUpstream': '跟随上游默认',
  'row.modelReasoningFollowUpstreamNamed': '{effort}（上游默认）',

  'row.modelMultimodal': '多模态',
  'row.modelFree': '免费',
  // 见 en 侧同名注释：上游只给 `is_free` 布尔量，这句解释由插件自己写。
  'row.modelFreeHint': '倍率为 0，不消耗积分',
  // 窗口外灰显时的悬停前缀，见 en 侧同名注释。
  'row.promoPending': '当前未生效，{start} 起生效',
  // 见 en 侧同名注释：显示的是活动实际价时补一句基准价（issue #41）。
  'row.ratePromoHint': '活动价，基准价 x{base}',
  'row.modelImage': '图片',
  'row.modelImageText': '厂商文档标注该模型为纯文本，不接收图片输入',
  'row.modelImageUnverified': '该模型的原生多模态能力未经核实；除非你确定它能读图，否则请保持关闭',
  'row.modelOff': '可关闭思考',
  'row.modelOffHint': '为该模型提供「关闭思考」档位',
  'row.modelFallback': '内置目录（上游暂不可达）',
  // 负载档位悬停（见 en 侧同名注释）。
  'row.loadIdle': '空闲',
  'row.loadNormal': '正常',
  'row.loadBusy': '轻微拥堵',
  'row.loadCongested': '极度拥堵',
  'row.loadUnavailable': '不可用',
  'row.modelNoProbe': '测试',
  'row.modelUnknown': '未知',
  'row.modelCapabilityPending': '仅展示 Qoder 接口明确公布的模型能力。',
  'row.probe': '测试',
  'row.probing': '测试中…',
  'row.probeHint': '发一条真实请求测试模型，会消耗少量积分。',
  'row.probeOk': '✓ 可用',
  'row.probeOkMs': '✓ 可用（{ms}）',
  'row.probeRateLimitedUnknown': '✗ 被限流 · 恢复时间未知',
  'row.probeRateLimitedAt': '✗ 被限流 · {at} 恢复',
  // 「用量已达上限」而不是「积分不足」：这一档收的是整个配额族（官方码表 110
  // 当日次数用尽 / 113 配额耗尽 / 115-119 Credits 耗尽 / 122 Billing Group 上限）。
  // 实测 110 那个账号**还有 500 积分**、`isQuotaExceeded: false` —— 说「积分不足」
  // 是第二句自相矛盾的话（本轮刚为第一句发过 0.4.1）。恢复时刻也可能来自上游
  // 的重置句子而非积分包到期，所以 {at} 不带「积分包」这个限定。
  'row.probeOutOfCreditUnknown': '✗ 用量已达上限 · 恢复时间未知',
  'row.probeOutOfCreditAt': '✗ 用量已达上限 · {at} 恢复',
  'row.probeCredentialRejected': '✗ PAT 无效，请更换 PAT 或切换账号',
  'row.probePolicyRejected': '✗ 内容触发策略限制，更换 PAT 无效',
  'row.probeNotFound': '✗ 上游不认识这个模型',
  // 排队**不是**「连不上上游」（issue #26）：上游明说服务是好的、只是这个模型
  // 在排队。说清「等多久」与「排在第几位」—— 用户看到红色的「连不上上游」
  // 会以为账号坏了、要求换 PAT。
  'row.probeQueuedUnknown': '✗ 排队中 · 恢复时间未知',
  'row.probeQueuedAt': '✗ 排队中 · {at} 恢复',
  'row.probeQueuedCount': '前面还有 {count} 个',
  'row.probeUnavailable': '✗ Qoder 未正常响应',
  'row.probeFailed': '✗ 测试失败',
  'row.probeFailedStatus': '✗ 测试失败（HTTP {status}）',
  'row.probeError': '无法执行测试：{message}',
  'row.cheer': '鼓励一下',
  'row.docsHint': '如何创建 PAT？',

  // ---- 账号池 ----
  'row.poolTitle': '账号',
  'row.poolNoCandidate': '账号池里目前没有可用的账号。',
  // 用「用量已达上限」而不是「积分耗尽」，与 `poolExcludedOutOfCredit` 芯片同一
  // 口径：这档收的是整个配额族（含官方 110 当日次数用尽），而实测那个账号
  // **还有 500 积分** —— 一句话里两个说法会当面对撞。
  'row.poolNoCandidateHint': '限流、达上限、排队或被拒；多数会自动恢复，被拒需更换 PAT。',
  'row.poolEmptyHint': '暂无账号，请通过「添加 PAT」或「导入账号」添加。',
  'row.poolTestAll': '批量测试',
  'row.poolCheckinAll': '批量签到',
  'row.poolCheckingIn': '签到中…',
  'row.poolLogCheckinStart': '开始为 {count} 个账号签到',
  'row.poolLogCheckinClaimed': '{accountName}：已领取',
  'row.poolLogCheckinClaimedAmount': '{accountName}：已领取 {credit} Credits',
  'row.poolLogCheckinAlready': '{accountName}：今天已领过',
  'row.poolLogCheckinFailed': '{accountName}：签到失败 — {message}',
  'row.poolLogCheckinDone': '签到完成',
  'row.poolTesting': '测试中…',
  'row.poolBusyHint': '正在逐个测试账号…',
  'row.poolTargetAuto': '自动',
  'row.poolTargetFree': '自动选中的免费模型：{model}',
  'row.poolTargetPreferred': '你指定的模型：{model}',
  'row.poolTargetCurrentPreferred': '当前：{model}（你指定）。',
  'row.poolTargetCurrentFree': '当前：{model}（自动挑选的免费模型）。',
  'row.poolTargetNone': '本区域没有可用来测试的倍率为 0 的免费模型。',
  'row.poolRank': '第 {rank} 位',
  'row.poolRankAuto': '自动排序',
  'row.poolRankHint': '排在前面的可用账号优先使用。',
  'row.poolRankExcluded': '第 {rank} 位 · 暂不参与',
  'row.poolRankExcludedHint': '当前不可用，恢复后按此顺序参与。',
  'row.poolRankAutoHint': '未排序：优先使用临期积分，其次按余额；点 ↑/↓ 指定顺序（临期积分优先）。',
  'row.poolMoveUp': '上移',
  'row.poolMoveDown': '下移',
  'row.poolMoveAria': '调整 {accountName} 的顺序',
  'row.poolTargetNoneHint': '本区域暂无免费模型。可刷新目录或手动指定目标。',
  'row.poolTargetStale': '你保存的目标模型已不在目录中：{model}',
  'row.poolTargetStaleHint': '目标模型已不在目录，请改选或切回自动。',
  'row.poolTargetStaleClear': '切回自动',
  'row.poolTargetStaleShort': '目标模型已失效',
  'row.poolTargetNoneShort': '无免费模型',
  'row.poolColumnAccount': '账号',
  'row.poolColumnCredits': '积分',
  'row.poolColumnProbe': '状态',
  'row.poolColumnCheckin': '签到',
  'row.poolColumnActions': '操作',
  'row.poolCheckedIn': '已签到',
  'row.poolCheckedInToday': '今日已签',
  'row.poolCheckinAvailable': '可签到',
  'row.poolNotCheckedIn': '未签到',
  'row.poolCheckinUnknown': '—',
  'row.poolCheckinNoActivity': '无活动',
  'row.poolCheckinFailed': '签到失败',
  // 今日 10:00（UTC+8）开窗前，每行按上游 `endAt` 显示「HH:mm 后可签」，不再跳动
  // 倒计时、也不自己编时间；开窗后已签显示「今日已签」，未签显示「可签到」。
  'row.poolCheckinNext': '{time} 后可签',
  'row.poolCheckinNextHint': '下一轮签到开启时间，到点可再签。',
  // 到点之后**不再重复「已签到」**：那是上一窗的状态，而此刻下一窗已经开了。
  // 两者并排（「已签到 · 现在可以签到」）就是一句自相矛盾的话。
  'row.poolCheckinDue': '现在可以签到',
  'row.poolCheckinDueHint': '新一轮签到已开启，可立即签到。',
  'row.poolNeverTested': '未测试',
  'row.poolTestedAt': '测试于 {at}',
  'row.poolExcludedRateLimited': '被限流',
  // 与 `probeOutOfCredit*` 同一理由：这一档收的是整个配额族，实测 110 的账号
  // 还有 500 积分 —— 芯片说「积分耗尽」会与同一行的积分数字当面对撞。
  'row.poolExcludedOutOfCredit': '用量已达上限',
  'row.poolExcludedRejected': '被拒绝',
  'row.poolExcludedQueued': '排队中',
  'row.poolExcludedUnusable': '不可用',
  'row.poolRetryUnknown': '恢复时间未知',
  // 兜底节奏那一档（issue #32）：上游与快照都没给时刻，池子在按自己的节奏重试。
  // 说「节奏」而不是「恢复时刻」——后者是上游的事实，我们手里没有。
  'row.poolRetryFallback': '每 30 分钟自动重试一次',
  // 原因行尾的解禁提示：「被限流 · 约 12 分钟后解禁」。
  // 用相对时长而不是绝对时刻 —— 读者要的是「还要等多久」。
  'row.unlockSuffix': '{when}后可用',
  // 推算出来的时刻要标明来源（issue #32）：这是按签到快照的当日额度窗口推的，
  // 不是上游在这条失败报文里说的。
  'row.unlockSuffixWindow': '{when}后可用（按今日额度窗口估算）',
  'row.remainingImminent': '即将恢复',
  'row.remainingMinutes': '约 {count} 分钟后',
  'row.remainingHours': '约 {count} 小时后',
  'row.remainingDays': '约 {count} 天后',
  'row.poolProbeJustNow': '刚刚',
  'row.poolProbeMinutesAgo': '{count} 分钟前',
  'row.poolProbeHoursAgo': '{count} 小时前',
  'row.poolProbeDaysAgo': '{count} 天前',
  'row.poolProbeTooltip': '{age}{source}',
  'row.poolProbeSourceTest': '手动测试',
  'row.poolProbeSourceLive': '聊天自动检测',
  'row.poolProbeSourceUnknown': '检测（来源未知）',
  'row.poolProbeReason': '原因：{message}',
  'row.poolProbeOtherModel': '测的是 {model}',
  'row.poolProbeOtherModelHint': '这条结论是针对另一个模型的，对当前选中的模型不作数。Qoder 按模型限流，同一个账号可能在一个模型上正常、在另一个上被限。',
  'row.poolEnabled': '启用账号池',
  'row.poolEnabledHint': '开：失败自动切换；关：固定使用所选账号。',
  'row.poolModeAuto': '自动换号',
  'row.poolModeManual': '手动选号',
  'row.poolAccountActions': '账号操作',
  'row.poolAutoCheckin': '每天自动签到',
  'row.poolAutoRunTitle': '自动运行',
  'row.poolAutoCheckinHint': '开：每天自动签到；关：仅手动签到。',
  'row.poolAutoCheckinToday': '今日：已签 {done} / {total}',
  'row.poolAutoCheckinDone': '今日：{total} 个全部已签',
  'row.poolAutoCheckinPending': '待重试 {count} 个',
  'row.poolAutoCheckinFailed': '上次失败：{message}',
  'row.poolAutoCheckinLastResult': '上次结果：{message}',
  'row.poolManualAccountLabel': '使用哪个账号',
  'row.poolManualAccountNone': '当前没有生效的账号',
  'row.poolTargetLabel': '测试模型（所有账号共用）',
  'row.poolTargetHint': '所有账号共用同一测试模型；「自动」会选免费模型。',
  'row.poolTargetAutoOption': '自动（选免费模型）',
  'row.poolTargetStaleOption': '已保存的目标已下架：{model}',
  'row.poolProbeSizeLabel': '测试文本大小',
  'row.poolProbeSizeHint': '文本越大越准，也更费积分。',
  'row.poolProbeSizeDefault': '默认（2.5 万）',
  'row.poolProbeSizeOption': '{tokens} 万 token',
  'row.poolSaved': '保存',
  'row.poolSaving': '保存中…',
  'row.poolSaveFailed': '保存失败：{message}',
  'row.poolSavedStaleRefresh': '已保存，但面板未能重新读取。设置已写入；下次刷新后会显示。',
  'row.poolDiscard': '放弃修改',
  'row.poolDirty': '● 有未保存的修改',
  'row.poolLogTitle': '活动记录',
  'row.poolLogCount': '{count} 条记录',
  'row.poolAdvancedTitle': '测试选项',
  'row.poolAdvancedSummary': '模型与测试文本大小',
  'row.poolLogClear': '清空',
  'row.poolLogEmpty': '尚无活动。测试与账号切换都会记录在这里。',
  'row.poolLogTestStart': '开始测试 {count} 个账号 × {model}',
  'row.poolLogTestRow': '{accountName}：{outcome}',
  'row.poolLogTestDone': '测试完成，已重新计算候选账号',
  'row.poolLogTestRowMalformed': '{accountName}：Host 未返回该账号的结果',
  'row.poolLogBatchFailed': '批量操作失败 —— 没有执行：{message}',
  // 同英文侧：这一行没结果 ≠ 整批没有目标。
  'row.poolLogTestNoneRan': '没有测任何账号：本池勾选的账号当前都没有可用的 PAT。',
  'row.poolMembersTitle': '账号名单',
  'row.poolMembersHint': '仅勾选的账号参与自动换号、签到与测试。',
  'row.poolSelectAll': '全选',
  'row.poolSelectNone': '全不选',
  'row.poolSelectedCount': '已选 {count} / {total}',
  'row.poolCreditsDetailTitle': '积分包明细 · {accountName}',
  'row.poolCreditsDetailAria': '{accountName} 的积分包明细',
  'row.poolCreditsDetailClose': '关闭',
  'row.poolCreditsDetailTotal': '余额 {count}',
  'row.poolCreditsDetailExpires': '到期 {time}',
  'row.poolNoneSelectedHint': '请至少勾选一个账号。',
  'row.poolSelectAria': '把 {accountName} 加入本区域的账号池',
  'row.poolCurrentBadge': '在用',
  'row.poolCurrentHeader': '当前使用：{account}',
  // 接管态的标题芯片（池开着、选中号被排除时，current 落在接管者身上）。
  // 用户实拍曾见「当前使用」与「用量已达上限」并存 —— 方向要说清楚：每个
  // 请求仍先打给选中号，首字节前被拒才由这个号接管并计费。两个事实必须一起
  // 出现，否则「当前使用」读起来像撒谎。
  'row.poolCurrentHeaderFailover': '当前使用：{account}（为被排除的选中号接管）',
  'row.poolCurrentBadgeFailover': '接管中',
  'row.poolCurrentHintFailover': '选中账号暂不可用，请求先试该账号，失败后由当前账号接管。',
  'row.poolCurrentHintSelected': '区域手动选中的就是这个账号，请求直接发给它。',
  'row.poolSelectAsCurrentHint': '点选 {accountName} 为当前在用账号',
  'row.poolCurrentHeaderUnavailable': '当前没有可用的账号',
  'row.poolCurrentHintUnavailable': '所有账号暂不可用，请求将失败；恢复后自动回池。',
  'row.poolNotMember': '未入池',
  'row.poolServingOutside': '「{account}」正在使用，但未加入账号名单；不会参与自动换号、签到与测试。',
  'row.poolUnsavedMembers': '勾选已改动 —— 保存后生效',
  'row.poolRowTest': '测试',
  'row.poolRowDelete': '删除',
  'row.poolRowDeleteHint': '删除将同时清除已保存的 PAT；仅移出轮换请取消勾选并保存。',
  'row.poolRowDeleteAria': '删除账号 {accountName}',
  'row.poolDeleteConfirm': '彻底删除 {accountName} 及其 PAT？不可恢复。',
  'row.poolDeleteConfirmAria': '确认删除 {accountName}',
  'row.poolDeleteConfirmYes': '彻底删除',
  'row.poolDeleteCancel': '保留',
  'row.poolRowDeleting': '正在删除账号…',
  'row.poolRowRemoved': '{accountName}：已删除，保存的 PAT 一并抹掉。',
  'row.poolErrNotDeletable': '此 PAT 来自应用设置或环境变量，请在原处删除。',
  'row.poolErrUnavailable': '账号池接口不可用，请重启应用；若仍不可用请重装插件。',
  'row.poolErrFailed': '批量操作在宿主侧失败：{message}',
  'row.poolErrHttp': '请求被拒绝（HTTP {status}），请确认插件为最新版本后重试。',
  'row.poolErrNoMembers': '请先勾选至少一个账号并保存。',
  'row.poolErrNoLiveMembers': '勾选的账号均无可用 PAT，请更换 PAT 或勾选其他账号。',
  'row.poolErrNoFreeModel': '本区域没有可用的免费模型，请刷新目录或指定目标模型。',
  'row.poolErrNoCheckin': '本区域没有每日签到 —— 这里不提供该操作。',
  'row.poolErrStaleModel': '目标模型已不在本区域目录中。请改选一个，或切回自动。',
  // 405 且响应体为空或不可解析时，说明不是本插件拒绝该方法，而是宿主 HTTP 层
  // 在为一个从未注册的路由作答——即宿主进程仍在跑更旧的构建。修复方式是重启应用，
  // 而不是重装或升级本插件。（对应 workbuddy 对 #86 的修复，否则会误导用户
  // "请确认插件是最新版本"，而插件其实已经是最新的。）
  'row.poolErrRouteMissing': '应用版本不支持该接口，请重启应用；不要重装或升级插件。',
  'row.requestFailed': '请求失败',
  'row.requestFailedHint': '刷新失败——下方为上次加载的数据：{message}',

  // ---- 对话框积分 ----
  'row.showCreditsCn': '在对话框显示 QD CN 积分',
  'row.showCreditsGlobal': '在对话框显示 QD AI 积分',
  'row.showCreditsCnHint': '输入框内的国内版积分读数，点击看各账号余额；每 5 分钟刷新。',
  'row.showCreditsGlobalHint': '输入框内的国际版积分读数，点击看各账号余额；每 5 分钟刷新。',
  // ---- 活动区显示开关 ----
  'row.showCampaigns': '显示活动',
  'row.showCampaignsHint': '在标签栏上方显示活动，仅供查看；签到仍在账号池。',
  'row.showCreditsCnDesc': '输入框读数：QD CN · 余额（仅 CN 模型）。',
  'row.showCreditsGlobalDesc': '输入框读数：QD AI · 套餐（仅国际版模型）。',
  'row.creditPositionLabel': '显示位置',
  'row.creditPositionAria': '{region} 积分读数的位置',
  'row.creditPositionComposer': '输入框工具栏',
  'row.creditPositionStats': '输入框下方',
  'row.creditPositionHint': '读数位置；若工具栏被占用，改选「输入框下方」。',
  'row.sidebarPanelLabel': '在侧边栏显示 Qoder',
  'row.sidebarPanelHint': '在侧边栏加入整屏 Qoder 页，点击即生效，无需保存。',
  'row.sidebarPanelFailed': '侧边栏开关没能保存：{message}',
  'row.pollMinutesLabel': '自动刷新上游',
  'row.pollMinutesHint': '积分与插件配置页的刷新间隔（分钟），立即生效。',
  'row.pollMinutesAria': '上游自动刷新间隔',
  'row.pollMinutesOption': '每 {minutes} 分钟',
  'row.pollMinutesFailed': '刷新间隔没能保存：{message}',
  // 见 en 侧同名注释。
  'row.loadRefreshLabel': '负载刷新间隔',
  'row.loadRefreshHint': '模型负载图标的刷新间隔，与积分刷新分开。',
  'row.loadRefreshAria': '模型负载刷新间隔',
  'row.loadRefreshOption': '每 {seconds} 秒',
  'row.loadRefreshOff': '仅手动刷新',
  'row.loadRefreshFailed': '负载刷新间隔没能保存：{message}',
  'nav.panel': 'Qoder',
  'nav.back': '返回会话',
  'row.quotaExhaustedTitle': '上游报额度耗尽',
  'row.quotaExhaustedDetail': '最近一次 {time}（错误码 {code}）。各账号明细见账号池；池关闭时仅此处可见。',
  'composer.pointsCn': 'QD CN',
  'composer.pointsGlobal': 'QD AI',
  'composer.panelTitleCn': 'QD CN 积分',
  'composer.panelTitleGlobal': 'QD AI 积分',
  'composer.account': '账号',
  // 专属积分包那一列（issue #38），见 en 侧同名注释：表头优先用上游自己的话。
  'composer.dedicated': 'SOTA',
  'composer.dedicatedHint': '专属积分，仅在使用绑定模型时优先抵扣，不计入「积分」列。',
  'composer.dedicatedExpires': '{time} 到期',
  // issue #43：不再写「合计剩余」——不同用途的包相加是个花不掉的数。
  'composer.dedicatedMultiple': '共 {count} 个专属包，各自余额见下',
  'composer.credits': '积分',
  'composer.switchTo': '切换到 {account}',
  'composer.noAccounts': '该区域暂无账号',
  'composer.signedOut': '未登录',
  'composer.openSettings': '设置',
  'composer.openSettingsHint': '在左侧「插件」中打开 Qoder 配置（账号池、模型目录、诊断）',
  'composer.refresh': '刷新',
  'composer.refreshing': '正在刷新…',
  'composer.refreshHint': '逐个探测本区账号，约 1 分钟，会消耗少量积分。',
  'composer.refreshAccountsFailed': '账号状态刷新失败',
  'composer.refreshFailed': '积分刷新失败',
  'composer.lastRefresh': '最近刷新',
  'composer.dataStale': '未更新',
  // 第二行的「当前选用」提示：能用的号本来就是绿点，哪一个是它靠这行字说。
  'composer.currentPick': '当前选用',
  // 胶囊悬停：这个数字是**哪个号**的，见 en 侧同名注释。
  'composer.billingAccount': '当前计费的账号：{name}',
  'composer.panelTitle': 'Qoder 积分',
  // 机器读的一条，见 en 侧同名的注释。
  'promo.locale': 'zh-CN',
}

/** Localized copy lookup, with optional interpolation. */
export type Translate = (key: QoderSettingsKey, params?: Record<string, unknown>) => string

/**
 * 卡片文案的语种字典。
 *
 * 宿主 0.2.2-rc.1 把 `locale.register` 的签名从 `Record<BuiltInLocaleId, …>`
 * 加宽成 `Record<BuiltInLocaleId, …> & Record<LocaleId, …>`（`LocaleId = string`），
 * 实参因此必须带 string 索引签名 —— 而那正是 `{ zh, en }` 这种固定接口缺的东西。
 *
 * 索引签名在这里**不降低**键校验：`zh` / `en` 仍是各自完整的
 * `Record<QoderSettingsKey, string>`，缺键、多键照旧是编译错误。它只是允许
 * （而非要求）在双语之外追加 `de` / `ja` 这类新语种 —— 宿主 0.2.2 一次加了
 * de / es / fr / ja / pt / ru 六种，缺的语种按英文兜底，所以双语仍然合法。
 */
export interface QoderLocale {
  zh: Record<QoderSettingsKey, string>
  en: Record<QoderSettingsKey, string>
  [language: string]: Record<QoderSettingsKey, string>
}
export const qoderLocales: QoderLocale = { zh, en }

/** 模板字符串渲染（{var} → value）。 */
export function render(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? `{${name}}`)
}
