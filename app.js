(function (CL) {
'use strict';

// ClauseLens — 主交互控制器（黑曜石光学棱镜首屏 + 四维审阅工作台）
const {
  CONTRACT_SAMPLES,
  analyzeContract,
  computeProjectedScore,
  extractContractParams,
  SCENARIO_CATALOG,
  runScenarioSimulation,
  renderComparisonSvg,
  buildRedlineDiffHtml,
  buildCleanRevisedContract,
  PUSHBACK_CARDS,
  getOfflineSparringReply,
  loadLlmConfig,
  saveLlmConfig,
  isLlmConfigured,
  runDeepLlmAudit,
  runLlmSparringTurn
} = CL;

const state = {
  sampleKey: 'lease',
  preferredType: 'auto',
  rawText: CONTRACT_SAMPLES.lease.text,
  customTitle: CONTRACT_SAMPLES.lease.title,
  customSubtitle: CONTRACT_SAMPLES.lease.subtitle,
  analysis: null,
  adoptedIds: new Set(),
  selectedRiskId: null,
  activeTab: 'audit',
  auditFilter: 'all',
  redlineMode: 'diff',
  negSubView: 'scripts',
  isEditing: false,

  simParams: null,
  simScenarioId: 'early_exit',
  simSliderValue: 4,

  negRiskId: null,
  negTone: 'gentle',
  sparringHistory: [],
  sparringRound: 0,

  llmConfig: loadLlmConfig(),
  prismApi: { spin: () => {}, setHeadline: () => {} }
};

const dom = {
  prismHero: document.getElementById('prismHero'),
  sceneCanvas: document.getElementById('scene'),
  heroLoader: document.getElementById('heroLoader'),
  heroFallback: document.getElementById('heroFallbackHeadline'),
  heroPrev: document.getElementById('heroPrev'),
  heroNext: document.getElementById('heroNext'),
  heroDots: Array.from(document.querySelectorAll('.hero-dot')),
  heroNavSampleLinks: Array.from(document.querySelectorAll('[data-hero-sample]')),
  navOpenCustom: document.getElementById('navOpenCustom'),
  navOpenLlm: document.getElementById('navOpenLlm'),
  heroSceneCaption: document.getElementById('heroSceneCaption'),
  heroRiskCount: document.getElementById('heroRiskCount'),
  workbench: document.getElementById('workbench'),

  switchBtns: Array.from(document.querySelectorAll('.switch-btn[data-sample]')),
  btnOpenCustom: document.getElementById('btnOpenCustom'),
  btnOpenLlm: document.getElementById('btnOpenLlm'),
  llmStatusText: document.getElementById('llmStatusText'),

  scoreCurrent: document.getElementById('scoreCurrent'),
  scoreProjected: document.getElementById('scoreProjected'),
  gradeBadge: document.getElementById('gradeBadge'),
  kpiType: document.getElementById('kpiType'),
  kpiHigh: document.getElementById('kpiHigh'),
  kpiMed: document.getElementById('kpiMed'),
  kpiMissing: document.getElementById('kpiMissing'),
  kpiAdopted: document.getElementById('kpiAdopted'),

  docTitle: document.getElementById('docTitle'),
  docSubtitle: document.getElementById('docSubtitle'),
  contractTypeSelect: document.getElementById('contractTypeSelect'),
  btnToggleEdit: document.getElementById('btnToggleEdit'),
  folioPinBar: document.getElementById('folioPinBar'),
  folioViewer: document.getElementById('folioViewer'),
  folioEditorWrap: document.getElementById('folioEditorWrap'),
  contractTextarea: document.getElementById('contractTextarea'),
  fileInput: document.getElementById('fileInput'),
  btnApplyEdit: document.getElementById('btnApplyEdit'),

  tabBtns: Array.from(document.querySelectorAll('.tab-btn')),
  tabCountAudit: document.getElementById('tabCountAudit'),
  tabCountRedline: document.getElementById('tabCountRedline'),
  tabPanels: {
    audit: document.getElementById('panel-audit'),
    simulator: document.getElementById('panel-simulator'),
    redline: document.getElementById('panel-redline'),
    negotiate: document.getElementById('panel-negotiate')
  },

  filterPills: Array.from(document.querySelectorAll('.filter-pill')),
  riskSectionBlock: document.getElementById('riskSectionBlock'),
  missingSectionBlock: document.getElementById('missingSectionBlock'),
  auditSummaryLine: document.getElementById('auditSummaryLine'),
  btnAdoptAll: document.getElementById('btnAdoptAll'),
  btnDeepLlmAudit: document.getElementById('btnDeepLlmAudit'),
  llmAuditOutput: document.getElementById('llmAuditOutput'),
  riskList: document.getElementById('riskList'),
  missingList: document.getElementById('missingList'),

  paramGrid: document.getElementById('paramGrid'),
  simScenarioTabs: document.getElementById('simScenarioTabs'),
  simScenarioTitle: document.getElementById('simScenarioTitle'),
  simScenarioDesc: document.getElementById('simScenarioDesc'),
  simSliderLabel: document.getElementById('simSliderLabel'),
  simSliderReadout: document.getElementById('simSliderReadout'),
  simSlider: document.getElementById('simSlider'),
  simSavedAmount: document.getElementById('simSavedAmount'),
  simReductionBadge: document.getElementById('simReductionBadge'),
  simChartHost: document.getElementById('simChartHost'),
  simBreakdownBody: document.getElementById('simBreakdownBody'),
  simNote: document.getElementById('simNote'),

  redlineModeBtns: Array.from(document.querySelectorAll('[data-redline-mode]')),
  redlineMeta: document.getElementById('redlineMeta'),
  redlineLegend: document.getElementById('redlineLegend'),
  btnCopyClean: document.getElementById('btnCopyClean'),
  btnDownloadClean: document.getElementById('btnDownloadClean'),
  redlinePreview: document.getElementById('redlinePreview'),

  negViewBtns: Array.from(document.querySelectorAll('[data-neg-view]')),
  negViewScripts: document.getElementById('negViewScripts'),
  negViewSparring: document.getElementById('negViewSparring'),
  negRiskSelect: document.getElementById('negRiskSelect'),
  toneBtns: Array.from(document.querySelectorAll('.tone-btn')),
  wechatScriptText: document.getElementById('wechatScriptText'),
  wechatLawHint: document.getElementById('wechatLawHint'),
  btnCopyScript: document.getElementById('btnCopyScript'),
  pushbackList: document.getElementById('pushbackList'),
  sparringModeNote: document.getElementById('sparringModeNote'),
  btnResetSparring: document.getElementById('btnResetSparring'),
  sparringLog: document.getElementById('sparringLog'),
  sparringQuickChips: document.getElementById('sparringQuickChips'),
  sparringForm: document.getElementById('sparringForm'),
  sparringInput: document.getElementById('sparringInput'),

  llmDialog: document.getElementById('llmDialog'),
  llmConfigForm: document.getElementById('llmConfigForm'),
  btnCloseLlm: document.getElementById('btnCloseLlm'),
  btnClearLlm: document.getElementById('btnClearLlm'),
  inputBaseUrl: document.getElementById('inputBaseUrl'),
  inputModel: document.getElementById('inputModel'),
  inputApiKey: document.getElementById('inputApiKey'),

  toast: document.getElementById('toast')
};

let toastTimer = null;
function showToast(msg) {
  dom.toast.textContent = msg;
  dom.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.hidden = true;
  }, 2400);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function padTwo(n) {
  return String(Math.max(0, Number(n) || 0)).padStart(2, '0');
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    document.body.removeChild(area);
    showToast(okMsg);
  }
}

function updateLlmBadge() {
  const ready = isLlmConfigured(state.llmConfig);
  dom.llmStatusText.textContent = ready ? `大模型已连接 (${state.llmConfig.model})` : '离线引擎就绪';
  dom.sparringModeNote.textContent = ready
    ? `已接入 ${state.llmConfig.model} 实时扮演谈判对手：直接输入协商话术，AI 将模拟真实房东/HR 与你多轮过招并给出战术点评。`
    : '离线演练模式就绪：输入协商话术或点击快捷提问，模拟房东/HR 真实博弈回应并获取策略点评。';
}

function syncHeroState() {
  const mode = state.isEditing ? 'custom' : state.sampleKey;
  dom.heroDots.forEach((dot) => {
    dot.classList.toggle('is-active', dot.dataset.dotMode === mode);
  });

  if (state.analysis) {
    dom.heroRiskCount.textContent = padTwo(state.analysis.stats.totalRisks);
    dom.heroSceneCaption.textContent = `当前透视 · ${state.analysis.typeLabel}（已检出 ${state.analysis.stats.totalRisks} 项陷阱）`;
  }
}

function loadSample(key, { scrollToWorkbench = false, spinDir = 0 } = {}) {
  const sample = CONTRACT_SAMPLES[key];
  if (!sample) return;
  state.sampleKey = key;
  state.rawText = sample.text;
  state.customTitle = sample.title;
  state.customSubtitle = sample.subtitle;
  state.preferredType = 'auto';
  dom.contractTypeSelect.value = 'auto';

  dom.switchBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.sample === key));
  dom.btnOpenCustom.classList.remove('is-active');
  setEditMode(false);
  runFullAnalysis();

  if (spinDir !== 0) {
    state.prismApi.spin((Math.PI / 2) * spinDir);
  }
  if (scrollToWorkbench) {
    dom.workbench.scrollIntoView({ behavior: 'smooth' });
  }
  showToast(`已切换至：${sample.title}`);
}

function openCustomMode({ scrollToWorkbench = false } = {}) {
  state.sampleKey = 'custom';
  dom.switchBtns.forEach((b) => b.classList.remove('is-active'));
  dom.btnOpenCustom.classList.add('is-active');
  state.customTitle = '自定义粘贴合同文本';
  state.customSubtitle = '粘贴或导入你的真实合同，本地规则引擎即时高亮陷阱并生成修订方案';
  setEditMode(true);
  syncHeroState();
  if (scrollToWorkbench) {
    dom.workbench.scrollIntoView({ behavior: 'smooth' });
  }
  setTimeout(() => dom.contractTextarea.focus(), 180);
}

function resetSparring() {
  const isLease = state.analysis?.type === 'lease';
  state.sparringRound = 0;
  state.sparringHistory = [
    {
      sender: 'opponent',
      text: isLease
        ? '你好呀，合同我发你了，押二付三咱们今天定下来吧？这模板以前租客都是直接签的，你看看没问题就签字吧。'
        : '同学你好，实习/录用协议已经发你邮箱了。这是公司法务统一模板，一般同学都没问题，你方便的话今天签完回传给我哦。',
      coachTip: '开场建议：先肯定合作意愿（“房子我很喜欢/非常期待加入团队”），再平和聚焦最关键的 1–2 条修改诉求。'
    }
  ];
  renderSparring();
}

function runFullAnalysis({ preserveAdopted = false } = {}) {
  const analysis = analyzeContract(state.rawText, state.preferredType);
  state.analysis = analysis;

  if (!preserveAdopted) {
    state.adoptedIds = new Set(
      analysis.findings.filter((f) => f.severity === 'high').slice(0, 3).map((f) => f.id)
    );
  } else {
    const validIds = new Set([
      ...analysis.findings.map((f) => f.id),
      ...analysis.missingClauses.map((m) => m.id)
    ]);
    state.adoptedIds = new Set([...state.adoptedIds].filter((id) => validIds.has(id)));
  }

  state.selectedRiskId = analysis.findings[0]?.id || null;
  state.negRiskId = analysis.findings[0]?.id || null;
  state.simParams = extractContractParams(analysis.text, analysis.type);

  const catalog = SCENARIO_CATALOG[analysis.type];
  if (!catalog.some((s) => s.id === state.simScenarioId)) {
    state.simScenarioId = catalog[0].id;
    state.simSliderValue = catalog[0].sliderDefault;
  }

  dom.llmAuditOutput.hidden = true;
  dom.llmAuditOutput.textContent = '';

  syncHeroState();
  renderSummary();
  renderFolio();
  renderAuditPanel();
  renderSimulatorPanel();
  renderRedlinePanel();
  renderNegotiationPanel();
  resetSparring();
}

function renderSummary() {
  const { stats, typeLabel } = state.analysis;
  const projected = computeProjectedScore(state.analysis, state.adoptedIds);

  dom.scoreCurrent.textContent = String(stats.score);
  dom.scoreProjected.textContent =
    state.adoptedIds.size > 0
      ? `修订后预计 ${projected} 分`
      : '勾选修订查看分值提升';

  dom.gradeBadge.textContent = stats.gradeLabel;
  dom.gradeBadge.className = `grade-badge grade-badge--${stats.gradeTone}`;

  dom.kpiType.textContent = typeLabel;
  dom.kpiHigh.textContent = `${stats.highCount} 项`;
  dom.kpiMed.textContent = `${stats.mediumCount} 项`;
  dom.kpiMissing.textContent = `${stats.missingCount} 项`;
  dom.kpiAdopted.textContent = `${state.adoptedIds.size} 项`;

  dom.tabCountAudit.textContent = String(stats.totalRisks + stats.missingCount);
  dom.tabCountRedline.textContent = String(state.adoptedIds.size);

  dom.docTitle.textContent = state.customTitle;
  dom.docSubtitle.textContent = state.customSubtitle;
}

function renderFolio() {
  const { text, findings } = state.analysis;

  dom.folioPinBar.innerHTML = findings
    .map((f, idx) => {
      const adopted = state.adoptedIds.has(f.id);
      const toneClass = adopted ? 'pin-btn--adopted' : `pin-btn--${f.severity}`;
      const activeClass = state.selectedRiskId === f.id ? ' is-selected' : '';
      return `<button type="button" class="pin-btn ${toneClass}${activeClass}" data-pin-id="${f.id}" title="${escapeHtml(f.category)}">${padTwo(idx + 1)}</button>`;
    })
    .join('');

  if (!text) {
    dom.folioViewer.innerHTML = '<p class="doc-para">当前合同内容为空，请点击“编辑原文”粘贴或导入合同文本。</p>';
    return;
  }

  let cursor = 0;
  let rich = '';
  findings.forEach((f, idx) => {
    if (f.start > cursor) {
      rich += escapeHtml(text.slice(cursor, f.start));
    }
    const adoptedClass = state.adoptedIds.has(f.id) ? ' clause-mark--adopted' : '';
    const selectedClass = state.selectedRiskId === f.id ? ' is-selected' : '';
    const pin = padTwo(idx + 1);
    rich += `<mark class="clause-mark clause-mark--${f.severity}${adoptedClass}${selectedClass}" tabindex="0" data-risk-id="${f.id}" title="${escapeHtml(f.category)}"><span class="mark-pin">${pin}</span>${escapeHtml(text.slice(f.start, f.end))}</mark>`;
    cursor = f.end;
  });
  if (cursor < text.length) {
    rich += escapeHtml(text.slice(cursor));
  }

  const lines = rich.split('\n');
  let htmlOut = '';
  let renderedTitle = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (!renderedTitle && !trimmed.includes('<mark') && trimmed.length <= 28) {
      htmlOut += `<div class="doc-head-title">${trimmed}</div>`;
      renderedTitle = true;
    } else if (/^第[一二三四五六七八九十百\d]+条/.test(trimmed) && !trimmed.includes('<mark')) {
      htmlOut += `<div class="doc-article-title">${trimmed}</div>`;
    } else {
      htmlOut += `<p class="doc-para">${trimmed}</p>`;
    }
  }

  dom.folioViewer.innerHTML = htmlOut;
}

function selectRisk(riskId, { scrollCard = false, scrollFolio = false } = {}) {
  state.selectedRiskId = riskId;
  if (riskId) state.negRiskId = riskId;

  renderAuditPanel();

  dom.folioViewer.querySelectorAll('.clause-mark').forEach((el) => {
    const active = el.dataset.riskId === riskId;
    el.classList.toggle('is-selected', active);
    if (active && scrollFolio) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  dom.folioPinBar.querySelectorAll('.pin-btn').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.pinId === riskId);
  });

  if (scrollCard) {
    const targetCard = dom.riskList.querySelector(`.risk-item[data-risk-id="${riskId}"]`);
    if (targetCard) targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  if (dom.negRiskSelect.value !== riskId && riskId) {
    dom.negRiskSelect.value = riskId;
    renderWechatScript();
  }
}

function applyAuditFilterVisibility() {
  dom.riskSectionBlock.hidden = state.auditFilter === 'missing';
  dom.missingSectionBlock.hidden = state.auditFilter === 'risks';
}

function renderAuditPanel() {
  const { findings, missingClauses } = state.analysis;
  const totalCheckable = findings.length + missingClauses.length;
  dom.auditSummaryLine.textContent = `共 ${findings.length} 处陷阱 · 点击条目展开详情`;
  dom.btnAdoptAll.textContent =
    state.adoptedIds.size >= totalCheckable && totalCheckable > 0 ? '取消全选' : '全选修订';

  applyAuditFilterVisibility();

  if (findings.length === 0) {
    dom.riskList.innerHTML =
      '<p class="section-note">本地规则引擎未命中常见霸王条款；建议检查下方缺失保护条款，或点击“AI 深度补审”。</p>';
  } else {
    dom.riskList.innerHTML = findings
      .map((f, idx) => {
        const isAdopted = state.adoptedIds.has(f.id);
        const isSelected = state.selectedRiskId === f.id;
        const pin = padTwo(idx + 1);
        return `
          <article class="risk-item risk-item--${f.severity}${isSelected ? ' is-selected' : ''}" data-risk-id="${f.id}">
            <div class="risk-summary-row" data-action="expand" data-id="${f.id}">
              <div class="risk-summary-main">
                <span class="risk-index-badge">${pin}</span>
                <span class="risk-tag risk-tag--${f.severity}">${f.severity === 'high' ? '高危' : '中危'}</span>
                <span class="risk-title-compact">${escapeHtml(f.title)}</span>
              </div>
              <label class="adopt-checkbox" title="采纳此修订" data-stop-expand="true">
                <input type="checkbox" data-adopt-id="${f.id}" ${isAdopted ? 'checked' : ''}>
                <span>${isAdopted ? '已选' : '采纳'}</span>
              </label>
            </div>
            ${
              isSelected
                ? `
              <div class="risk-detail-body">
                <p class="risk-explain">${escapeHtml(f.explanation)}</p>
                <div class="risk-law">
                  <strong>法条依据（${escapeHtml(f.lawRef)}）：</strong>${escapeHtml(f.lawSummary)}
                </div>
                <div class="risk-revision">
                  <strong>建议修订为：</strong>${escapeHtml(f.revision)}
                </div>
                <div class="risk-actions">
                  <button type="button" class="btn-ghost" data-action="locate" data-id="${f.id}">定位原文 ${pin}</button>
                  <div class="risk-link-group">
                    <button type="button" class="btn-outline" data-action="to-sim" data-impact="${f.impactKey}">算一算亏多少</button>
                    <button type="button" class="btn-outline" data-action="to-neg" data-id="${f.id}">看微信话术</button>
                  </div>
                </div>
              </div>
            `
                : ''
            }
          </article>
        `;
      })
      .join('');
  }

  if (missingClauses.length === 0) {
    dom.missingList.innerHTML = '<p class="section-note">核心保护条款均已具备，无明显遗漏。</p>';
  } else {
    dom.missingList.innerHTML = missingClauses
      .map((m) => {
        const isAdopted = state.adoptedIds.has(m.id);
        return `
          <article class="missing-item missing-item--${m.severity}">
            <div class="missing-head">
              <span class="risk-tag risk-tag--${m.severity}">${m.severity === 'high' ? '关键缺失' : '建议补齐'}</span>
              <label class="adopt-checkbox">
                <input type="checkbox" data-adopt-id="${m.id}" ${isAdopted ? 'checked' : ''}>
                <span>追加补充</span>
              </label>
            </div>
            <h4 class="missing-title">${escapeHtml(m.title)}</h4>
            <p class="risk-explain">${escapeHtml(m.why)}</p>
            <div class="risk-revision">
              <strong>补全条款：</strong>${escapeHtml(m.clause)}
            </div>
          </article>
        `;
      })
      .join('');
  }
}

function renderSimulatorPanel() {
  const type = state.analysis.type;
  const p = state.simParams;
  const fields =
    type === 'lease'
      ? [
          { key: 'monthlyRent', label: '月租金', unit: '元/月', extracted: p.monthlyRentExtracted },
          { key: 'depositAmount', label: '履约押金', unit: '元', extracted: p.depositExtracted },
          { key: 'electricRate', label: '合同电价', unit: '元/度', step: '0.05', extracted: p.electricExtracted }
        ]
      : [
          { key: 'monthlyPay', label: '约定月薪', unit: '元/月', extracted: p.payExtracted },
          { key: 'trainingPenalty', label: '离职赔款', unit: '元', extracted: p.trainingExtracted },
          { key: 'nonCompetePenalty', label: '竞业违约金', unit: '元', extracted: p.nonCompeteExtracted }
        ];

  dom.paramGrid.innerHTML = fields
    .map(
      (f) => `
      <div class="param-cell">
        <div class="param-head">
          <label class="param-label" for="param_${f.key}">${f.label}</label>
          <span class="param-source">${f.extracted ? '原文抽取' : '参考值'}</span>
        </div>
        <div class="param-input-row">
          <input class="param-input" type="number" id="param_${f.key}" data-param-key="${f.key}" value="${p[f.key]}" min="0" step="${f.step || '100'}">
          <span class="param-unit">${f.unit}</span>
        </div>
      </div>
    `
    )
    .join('');

  const scenarios = SCENARIO_CATALOG[type];
  dom.simScenarioTabs.innerHTML = scenarios
    .map(
      (s) => `
      <button type="button" class="sim-scenario-btn${s.id === state.simScenarioId ? ' is-active' : ''}" data-sim-id="${s.id}">
        ${escapeHtml(s.shortLabel)}
      </button>
    `
    )
    .join('');

  renderSimulationResult();
}

function renderSimulationResult() {
  const type = state.analysis.type;
  const scenarios = SCENARIO_CATALOG[type];
  const scenario = scenarios.find((s) => s.id === state.simScenarioId) || scenarios[0];

  dom.simSlider.min = String(scenario.sliderMin);
  dom.simSlider.max = String(scenario.sliderMax);
  const clamped = Math.min(scenario.sliderMax, Math.max(scenario.sliderMin, Number(state.simSliderValue)));
  state.simSliderValue = clamped;
  dom.simSlider.value = String(clamped);

  dom.simScenarioTitle.textContent = scenario.title;
  dom.simScenarioDesc.textContent = scenario.description;
  dom.simSliderLabel.textContent = scenario.sliderLabel;
  dom.simSliderReadout.textContent = `${clamped} ${scenario.sliderUnit}`;

  const result = runScenarioSimulation(type, scenario.id, state.simParams, clamped);
  const reductionPct =
    result.originalTotal > 0 ? Math.round((result.savedAmount / result.originalTotal) * 1000) / 10 : 0;

  dom.simSavedAmount.textContent = `¥${result.savedAmount.toLocaleString()}`;
  dom.simReductionBadge.textContent =
    reductionPct >= 100 ? '风险彻底清零（降幅 100%）' : `潜在损失直降 ${reductionPct}%`;
  dom.simChartHost.innerHTML = renderComparisonSvg(result);
  dom.simNote.textContent = result.note;

  dom.simBreakdownBody.innerHTML = result.breakdown
    .map(
      (row) => `
      <tr>
        <td>${escapeHtml(row.label)}</td>
        <td>¥${row.original.toLocaleString()}</td>
        <td>¥${row.revised.toLocaleString()}</td>
      </tr>
    `
    )
    .join('');
}

function renderRedlinePanel() {
  const totalAdopted = state.adoptedIds.size;
  const projected = computeProjectedScore(state.analysis, state.adoptedIds);
  dom.redlineMeta.textContent = `已采纳 ${totalAdopted} 项修订/补充 · 安全分预计升至 ${projected} 分`;
  dom.redlineLegend.hidden = state.redlineMode === 'clean';

  if (state.redlineMode === 'clean') {
    dom.redlinePreview.textContent = buildCleanRevisedContract(state.analysis, state.adoptedIds);
  } else {
    dom.redlinePreview.innerHTML = buildRedlineDiffHtml(state.analysis, state.adoptedIds);
  }
}

function renderNegotiationPanel() {
  const { findings, type } = state.analysis;

  if (findings.length === 0) {
    dom.negRiskSelect.innerHTML = '<option value="">当前无命中条款</option>';
  } else {
    dom.negRiskSelect.innerHTML = findings
      .map(
        (f, idx) =>
          `<option value="${f.id}" ${f.id === state.negRiskId ? 'selected' : ''}>${padTwo(idx + 1)} ${escapeHtml(f.category)}</option>`
      )
      .join('');
  }
  renderWechatScript();

  const cards = PUSHBACK_CARDS[type] || [];
  dom.pushbackList.innerHTML = cards
    .map(
      (card, idx) => `
      <details class="pushback-item"${idx === 0 ? ' open' : ''}>
        <summary>${escapeHtml(card.opponentLine)}</summary>
        <div class="pushback-body">
          <p><strong>潜台词拆解：</strong>${escapeHtml(card.subtext)}</p>
          <div class="pushback-reply">
            <strong>推荐高情商回应：</strong>${escapeHtml(card.counterScript)}
          </div>
          <p class="pushback-bottom">${escapeHtml(card.bottomLine)}</p>
          <div>
            <button type="button" class="btn-outline" data-copy-pushback="${idx}">复制回应话术</button>
          </div>
        </div>
      </details>
    `
    )
    .join('');

  const quickChips =
    type === 'lease'
      ? [
          '自然磨损不扣押金，7个工作日内退还行吗？',
          '若提前退租，我帮您找合格下家转租能免违约金吗？',
          '家电自然老化坏了应该由房东维修吧？'
        ]
      : [
          '一年期合同按规定试用期最多2个月、工资不低于80%，能改下吗？',
          '日常入职带教不该设12000元离职违约金，能删掉吗？',
          '实习期能帮买商业意外险并删掉竞业条款吗？'
        ];

  dom.sparringQuickChips.innerHTML = quickChips
    .map((q) => `<button type="button" class="quick-chip" data-quick-msg="${escapeHtml(q)}">${escapeHtml(q)}</button>`)
    .join('');
}

function renderWechatScript() {
  const target =
    state.analysis.findings.find((f) => f.id === state.negRiskId) || state.analysis.findings[0];

  if (!target) {
    dom.wechatScriptText.textContent = '当前文本未检出需谈判的显性风险条款。';
    dom.wechatLawHint.textContent = '';
    return;
  }

  dom.wechatScriptText.textContent = target.scripts[state.negTone] || target.scripts.gentle;
  dom.wechatLawHint.textContent = `底气来源：${target.lawRef}`;
}

function renderSparring() {
  const oppLabel = state.analysis.type === 'lease' ? '房东/代理（模拟对手）' : '企业 HR（模拟对手）';
  dom.sparringLog.innerHTML = state.sparringHistory
    .map(
      (turn) => `
      <div class="chat-turn chat-turn--${turn.sender}">
        <span class="chat-role">${turn.sender === 'user' ? '你' : oppLabel}</span>
        <div class="chat-bubble">${escapeHtml(turn.text)}</div>
        ${turn.coachTip ? `<div class="coach-tip">战术点评：${escapeHtml(turn.coachTip)}</div>` : ''}
      </div>
    `
    )
    .join('');
  dom.sparringLog.scrollTop = dom.sparringLog.scrollHeight;
}

function switchTab(tabKey) {
  state.activeTab = tabKey;
  dom.tabBtns.forEach((btn) => {
    const active = btn.dataset.tab === tabKey;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  Object.entries(dom.tabPanels).forEach(([key, panel]) => {
    const active = key === tabKey;
    panel.classList.toggle('is-active', active);
    panel.hidden = !active;
  });
}

function switchNegSubView(viewKey) {
  state.negSubView = viewKey;
  dom.negViewBtns.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.negView === viewKey));
  dom.negViewScripts.hidden = viewKey !== 'scripts';
  dom.negViewSparring.hidden = viewKey !== 'sparring';
  dom.btnResetSparring.hidden = viewKey !== 'sparring';
}

function setEditMode(editing) {
  state.isEditing = editing;
  dom.folioViewer.hidden = editing;
  dom.folioEditorWrap.hidden = !editing;
  dom.btnToggleEdit.textContent = editing ? '返回高亮视图' : '编辑原文';
  if (editing) {
    dom.contractTextarea.value = state.rawText;
  }
}

async function handleSparringSubmit(messageText) {
  const text = messageText.trim();
  if (!text) return;

  state.sparringHistory.push({ sender: 'user', text });
  renderSparring();
  dom.sparringInput.value = '';

  const ready = isLlmConfigured(state.llmConfig);
  if (ready) {
    state.sparringHistory.push({ sender: 'opponent', text: '对方正在输入回复……' });
    renderSparring();
    try {
      const res = await runLlmSparringTurn(
        state.llmConfig,
        state.analysis.type,
        state.sparringHistory.slice(0, -2),
        text
      );
      state.sparringHistory.pop();
      state.sparringHistory.push({ sender: 'opponent', text: res.reply, coachTip: res.coachTip });
      renderSparring();
      return;
    } catch (err) {
      state.sparringHistory.pop();
      showToast(`大模型调用失败，已平滑回退离线模拟：${err.message}`);
    }
  }

  const offlineRes = getOfflineSparringReply(state.analysis.type, text, state.sparringRound);
  state.sparringRound += 1;
  state.sparringHistory.push({
    sender: 'opponent',
    text: offlineRes.reply,
    coachTip: offlineRes.coachTip
  });
  renderSparring();
}

function openLlmModal() {
  dom.inputBaseUrl.value = state.llmConfig.baseUrl;
  dom.inputModel.value = state.llmConfig.model;
  dom.inputApiKey.value = state.llmConfig.apiKey;
  dom.llmDialog.showModal();
}

function bindEvents() {
  dom.heroPrev.addEventListener('click', () => {
    const nextKey = state.sampleKey === 'lease' ? 'internship' : 'lease';
    loadSample(nextKey, { spinDir: -1 });
  });

  dom.heroNext.addEventListener('click', () => {
    const nextKey = state.sampleKey === 'lease' ? 'internship' : 'lease';
    loadSample(nextKey, { spinDir: 1 });
  });

  dom.heroDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      const mode = dot.dataset.dotMode;
      if (mode === 'custom') {
        state.prismApi.spin(Math.PI / 2);
        openCustomMode({ scrollToWorkbench: true });
      } else {
        loadSample(mode, { spinDir: 1 });
      }
    });
  });

  dom.heroNavSampleLinks.forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      loadSample(link.dataset.heroSample, { scrollToWorkbench: true, spinDir: 1 });
    });
  });

  dom.navOpenCustom.addEventListener('click', (e) => {
    e.preventDefault();
    openCustomMode({ scrollToWorkbench: true });
  });

  dom.navOpenLlm.addEventListener('click', openLlmModal);

  dom.switchBtns.forEach((btn) => {
    btn.addEventListener('click', () => loadSample(btn.dataset.sample));
  });

  dom.btnOpenCustom.addEventListener('click', () => openCustomMode());

  dom.btnToggleEdit.addEventListener('click', () => {
    setEditMode(!state.isEditing);
    syncHeroState();
  });

  dom.btnApplyEdit.addEventListener('click', () => {
    const text = dom.contractTextarea.value.trim();
    if (!text) {
      showToast('请先粘贴或导入合同文本');
      return;
    }
    state.rawText = text;
    if (!Object.values(CONTRACT_SAMPLES).some((s) => s.text.trim() === text)) {
      state.customTitle = '自定义合同实时透视';
      state.customSubtitle = '已按正文自动识别合同类型、条款陷阱与金额参数';
    }
    setEditMode(false);
    runFullAnalysis();
    showToast('已完成全文透视审计');
  });

  dom.fileInput.addEventListener('change', (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '').trim();
      if (!content) {
        showToast('文件内容为空');
        return;
      }
      dom.contractTextarea.value = content;
      state.rawText = content;
      state.customTitle = `已导入：${file.name}`;
      state.customSubtitle = '本地文件仅在浏览器内存中解析，未上传任何服务器';
      setEditMode(false);
      runFullAnalysis();
      showToast(`已成功导入并审计：${file.name}`);
    };
    reader.readAsText(file, 'utf-8');
    ev.target.value = '';
  });

  dom.contractTypeSelect.addEventListener('change', () => {
    state.preferredType = dom.contractTypeSelect.value;
    runFullAnalysis();
  });

  dom.folioPinBar.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.pin-btn');
    if (!btn) return;
    switchTab('audit');
    if (state.auditFilter === 'missing') {
      state.auditFilter = 'all';
      dom.filterPills.forEach((p) => p.classList.toggle('is-active', p.dataset.filter === 'all'));
    }
    selectRisk(btn.dataset.pinId, { scrollFolio: true, scrollCard: true });
  });

  dom.folioViewer.addEventListener('click', (ev) => {
    const mark = ev.target.closest('.clause-mark');
    if (!mark) return;
    switchTab('audit');
    if (state.auditFilter === 'missing') {
      state.auditFilter = 'all';
      dom.filterPills.forEach((p) => p.classList.toggle('is-active', p.dataset.filter === 'all'));
    }
    selectRisk(mark.dataset.riskId, { scrollCard: true });
  });

  dom.folioViewer.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const mark = ev.target.closest('.clause-mark');
    if (!mark) return;
    ev.preventDefault();
    switchTab('audit');
    selectRisk(mark.dataset.riskId, { scrollCard: true });
  });

  dom.tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  dom.filterPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      state.auditFilter = pill.dataset.filter;
      dom.filterPills.forEach((p) => p.classList.toggle('is-active', p === pill));
      applyAuditFilterVisibility();
    });
  });

  dom.tabPanels.audit.addEventListener('change', (ev) => {
    const cb = ev.target.closest('input[data-adopt-id]');
    if (!cb) return;
    const id = cb.dataset.adoptId;
    if (cb.checked) state.adoptedIds.add(id);
    else state.adoptedIds.delete(id);
    renderSummary();
    renderFolio();
    renderAuditPanel();
    renderRedlinePanel();
  });

  dom.tabPanels.audit.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-stop-expand="true"]')) return;

    const btn = ev.target.closest('button[data-action]');
    if (btn) {
      const action = btn.dataset.action;
      if (action === 'locate') {
        selectRisk(btn.dataset.id, { scrollFolio: true });
      } else if (action === 'to-sim') {
        const impact = btn.dataset.impact;
        const catalog = SCENARIO_CATALOG[state.analysis.type];
        const target = catalog.find((s) => s.id === impact) || catalog[0];
        state.simScenarioId = target.id;
        state.simSliderValue = target.sliderDefault;
        switchTab('simulator');
        renderSimulatorPanel();
      } else if (action === 'to-neg') {
        state.negRiskId = btn.dataset.id;
        switchTab('negotiate');
        switchNegSubView('scripts');
        renderNegotiationPanel();
      }
      return;
    }

    const row = ev.target.closest('.risk-summary-row[data-action="expand"]');
    if (row) {
      selectRisk(row.dataset.id, { scrollFolio: true });
    }
  });

  dom.btnAdoptAll.addEventListener('click', () => {
    const allIds = [
      ...state.analysis.findings.map((f) => f.id),
      ...state.analysis.missingClauses.map((m) => m.id)
    ];
    if (state.adoptedIds.size >= allIds.length) {
      state.adoptedIds.clear();
      showToast('已取消全部修订勾选');
    } else {
      state.adoptedIds = new Set(allIds);
      showToast(`已一键采纳全部 ${allIds.length} 项修订与保护补充`);
    }
    renderSummary();
    renderFolio();
    renderAuditPanel();
    renderRedlinePanel();
  });

  dom.btnDeepLlmAudit.addEventListener('click', async () => {
    if (!isLlmConfigured(state.llmConfig)) {
      dom.llmAuditOutput.hidden = false;
      dom.llmAuditOutput.textContent =
        '当前为纯离线规则引擎模式，已完成全部高频陷阱标注与缺失条款审计。如需针对非标准自定义合同调用大模型深度补审，请点击右上角“离线引擎就绪”配置您的 API Key。';
      return;
    }
    dom.btnDeepLlmAudit.disabled = true;
    dom.llmAuditOutput.hidden = false;
    dom.llmAuditOutput.textContent = '正在调用已配置的大模型执行深度补充审阅……';
    try {
      const reply = await runDeepLlmAudit(state.llmConfig, state.analysis);
      dom.llmAuditOutput.textContent = `【大模型深度补充意见】\n${reply}`;
    } catch (err) {
      dom.llmAuditOutput.textContent = `大模型调用未成功（${err.message}）。请检查配置，离线审阅结果不受影响。`;
    } finally {
      dom.btnDeepLlmAudit.disabled = false;
    }
  });

  dom.paramGrid.addEventListener('input', (ev) => {
    const input = ev.target.closest('input[data-param-key]');
    if (!input) return;
    const key = input.dataset.paramKey;
    const num = Number(input.value);
    if (!Number.isNaN(num) && num >= 0) {
      state.simParams[key] = num;
      renderSimulationResult();
    }
  });

  dom.simScenarioTabs.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.sim-scenario-btn');
    if (!btn) return;
    const id = btn.dataset.simId;
    const target = SCENARIO_CATALOG[state.analysis.type].find((s) => s.id === id);
    if (!target) return;
    state.simScenarioId = id;
    state.simSliderValue = target.sliderDefault;
    dom.simScenarioTabs
      .querySelectorAll('.sim-scenario-btn')
      .forEach((b) => b.classList.toggle('is-active', b === btn));
    renderSimulationResult();
  });

  dom.simSlider.addEventListener('input', () => {
    state.simSliderValue = Number(dom.simSlider.value);
    renderSimulationResult();
  });

  dom.redlineModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.redlineMode = btn.dataset.redlineMode;
      dom.redlineModeBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderRedlinePanel();
    });
  });

  dom.btnCopyClean.addEventListener('click', () => {
    const clean = buildCleanRevisedContract(state.analysis, state.adoptedIds);
    copyText(clean, '已复制洁净修订版合同文本');
  });

  dom.btnDownloadClean.addEventListener('click', () => {
    const clean = buildCleanRevisedContract(state.analysis, state.adoptedIds);
    const blob = new Blob([clean], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ClauseLens_修订版_${state.analysis.typeLabel}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('已导出修订版 .txt 合同文件');
  });

  dom.negViewBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchNegSubView(btn.dataset.negView));
  });

  dom.negRiskSelect.addEventListener('change', () => {
    state.negRiskId = dom.negRiskSelect.value;
    renderWechatScript();
  });

  dom.toneBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.negTone = btn.dataset.tone;
      dom.toneBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderWechatScript();
    });
  });

  dom.btnCopyScript.addEventListener('click', () => {
    copyText(dom.wechatScriptText.textContent || '', '已复制微信协商话术');
  });

  dom.pushbackList.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-copy-pushback]');
    if (!btn) return;
    const idx = Number(btn.dataset.copyPushback);
    const card = PUSHBACK_CARDS[state.analysis.type]?.[idx];
    if (card) copyText(card.counterScript, '已复制拆招回应话术');
  });

  dom.sparringQuickChips.addEventListener('click', (ev) => {
    const chip = ev.target.closest('button[data-quick-msg]');
    if (!chip) return;
    handleSparringSubmit(chip.dataset.quickMsg);
  });

  dom.sparringForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    handleSparringSubmit(dom.sparringInput.value);
  });

  dom.btnResetSparring.addEventListener('click', () => {
    resetSparring();
    showToast('已重置实战谈判演练');
  });

  dom.btnOpenLlm.addEventListener('click', openLlmModal);
  dom.btnCloseLlm.addEventListener('click', () => dom.llmDialog.close());

  dom.btnClearLlm.addEventListener('click', () => {
    state.llmConfig = { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' };
    saveLlmConfig(state.llmConfig);
    updateLlmBadge();
    dom.llmDialog.close();
    showToast('已清除 API Key 并切回纯离线模式');
  });

  dom.llmConfigForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    state.llmConfig = {
      baseUrl: dom.inputBaseUrl.value.trim() || 'https://api.openai.com/v1',
      model: dom.inputModel.value.trim() || 'gpt-4o-mini',
      apiKey: dom.inputApiKey.value.trim()
    };
    saveLlmConfig(state.llmConfig);
    updateLlmBadge();
    dom.llmDialog.close();
    showToast(isLlmConfigured(state.llmConfig) ? '大模型配置已保存至本地浏览器' : '已保持纯离线模式');
  });
}

function startOfflineCanvasPrismFallback() {
  if (window.__CL_PRISM_READY) return;
  if (dom.heroLoader) dom.heroLoader.classList.add('done');
  const canvas = dom.sceneCanvas;
  const hero = dom.prismHero;
  if (!canvas || !hero) {
    if (dom.heroFallback) dom.heroFallback.hidden = false;
    return;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    if (dom.heroFallback) dom.heroFallback.hidden = false;
    return;
  }

  let angle = 0.42;
  let tilt = -0.25;
  let dragging = false;
  let px = 0;
  let py = 0;

  function draw2d() {
    if (window.__CL_PRISM_READY) return;
    const rect = hero.getBoundingClientRect();
    const W = Math.max(1, Math.round(rect.width));
    const H = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);

    const mobile = W < 768 || W / H < 1;
    const lines = ['See', 'Every', 'Clause'];
    let fs = Math.min(H * 0.21, W * (mobile ? 0.21 : 0.118));
    ctx.font = `800 ${fs}px Poppins, "Noto Sans SC", sans-serif`;
    const maxW = W * (mobile ? 0.9 : 0.5);
    let widest = 0;
    for (const l of lines) widest = Math.max(widest, ctx.measureText(l).width);
    if (widest > maxW && widest > 0) {
      fs *= maxW / widest;
      ctx.font = `800 ${fs}px Poppins, "Noto Sans SC", sans-serif`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const cx = W * (mobile ? 0.5 : 0.505);
    const cy = H * (mobile ? 0.45 : 0.468);
    const gap = fs * 1.07;
    const cap = fs * 0.7;

    ctx.fillStyle = '#e9e9e9';
    lines.forEach((l, i) => ctx.fillText(l, cx, cy + cap * 0.5 + (i - 1) * gap));

    const sx = W * (mobile ? 0.5 : 0.517);
    const sy = H * (mobile ? 0.45 : 0.488);
    const size = Math.min(H * 0.42, W * (mobile ? 0.44 : 0.28));
    const r = size * 0.14;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.sin(angle) * 0.28 + tilt * 0.35);

    const drawRoundRect = (w, h, rad) => {
      const x = -w / 2;
      const y = -h / 2;
      ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + w, y, x + w, y + h, rad);
      ctx.arcTo(x + w, y + h, x, y + h, rad);
      ctx.arcTo(x, y + h, x, y, rad);
      ctx.arcTo(x, y, x + w, y, rad);
      ctx.closePath();
    };

    drawRoundRect(size, size, r);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(10, 12, 16, 0.72)';
    ctx.fillRect(-size, -size, size * 2, size * 2);

    ctx.save();
    ctx.rotate(-(Math.sin(angle) * 0.28 + tilt * 0.35));
    ctx.scale(1.16, 1.16);
    const ox = -sx + Math.cos(angle) * 14;
    const oy = -sy + Math.sin(tilt) * 10;
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = 'rgba(255, 85, 110, 0.55)';
    lines.forEach((l, i) => ctx.fillText(l, cx + ox - 5, cy + oy + cap * 0.5 + (i - 1) * gap));
    ctx.fillStyle = 'rgba(80, 225, 255, 0.55)';
    lines.forEach((l, i) => ctx.fillText(l, cx + ox + 5, cy + oy + cap * 0.5 + (i - 1) * gap));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    lines.forEach((l, i) => ctx.fillText(l, cx + ox, cy + oy + cap * 0.5 + (i - 1) * gap));
    ctx.restore();
    ctx.restore();

    drawRoundRect(size, size, r);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawRoundRect(size * 0.86, size * 0.86, r * 0.8);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    if (!dragging) angle += 0.006;
    requestAnimationFrame(draw2d);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (window.__CL_PRISM_READY) return;
    dragging = true;
    px = e.clientX;
    py = e.clientY;
    canvas.classList.add('dragging');
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging || window.__CL_PRISM_READY) return;
    angle += (e.clientX - px) * 0.01;
    tilt += (e.clientY - py) * 0.008;
    px = e.clientX;
    py = e.clientY;
  });
  window.addEventListener('pointerup', () => {
    dragging = false;
    canvas.classList.remove('dragging');
  });

  state.prismApi = {
    spin(deltaRad) { angle += deltaRad * 0.6; },
    setHeadline() {}
  };
  requestAnimationFrame(draw2d);
}

function connectPrismBridge() {
  window.__CL_SET_PRISM_API = (api) => {
    window.__CL_PRISM_READY = true;
    state.prismApi = api;
  };
  if (window.__CL_PRISM_API) {
    window.__CL_PRISM_READY = true;
    state.prismApi = window.__CL_PRISM_API;
    return;
  }
  setTimeout(() => {
    if (!window.__CL_PRISM_READY) startOfflineCanvasPrismFallback();
  }, 2600);
}

updateLlmBadge();
bindEvents();
runFullAnalysis();
connectPrismBridge();
})(window.ClauseLens = window.ClauseLens || {});
