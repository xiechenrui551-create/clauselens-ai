(function (CL) {
  'use strict';

// ClauseLens — 合同数值实体自动抽取器 & “如果发生意外”违约情景算账沙盘

const CN_NUM_MAP = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十二: 12 };

function parseNumToken(raw, fallback) {
  if (!raw) return fallback;
  const cleaned = String(raw).replace(/[,，\s]/g, '');
  const numeric = Number(cleaned);
  if (!Number.isNaN(numeric) && numeric > 0) return numeric;
  if (CN_NUM_MAP[cleaned]) return CN_NUM_MAP[cleaned];
  return fallback;
}

function extractContractParams(text, type) {
  const source = text || '';
  if (type === 'lease') {
    const rentMatch = source.match(/月租金(?:为|：|:)?(?:人民币)?\s*(\d+(?:\.\d+)?)\s*元/);
    const depositAmtMatch = source.match(/(?:履约)?押金(?:为|：|:)?(?:人民币)?\s*(\d+(?:\.\d+)?)\s*元/);
    const depositModeMatch = source.match(/押([一二两三四1-4])付/);
    const termMatch = source.match(/租赁期限(?:为|：|:)?\s*(\d+|[一二三六十二]+)\s*个月/);
    const electricMatch = source.match(/电费(?:按|为)?\s*(\d+(?:\.\d+)?)\s*元\/度/);
    const waterMatch = source.match(/水费(?:按|为)?\s*(\d+(?:\.\d+)?)\s*元\/吨/);
    const penMonthMatch = source.match(/另行支付\s*(\d+|[一二两三])\s*个月租金作为违约金/);
    const penPctMatch = source.match(/剩余租期总租金的\s*(\d+)%/);

    const monthlyRent = parseNumToken(rentMatch?.[1], 3200);
    let depositAmount = parseNumToken(depositAmtMatch?.[1], 0);
    const depositMonths = depositModeMatch
      ? parseNumToken(depositModeMatch[1], 2)
      : depositAmount > 0
      ? Math.max(1, Math.round(depositAmount / monthlyRent))
      : 2;
    if (depositAmount <= 0) depositAmount = monthlyRent * depositMonths;

    return {
      monthlyRent,
      monthlyRentExtracted: Boolean(rentMatch),
      depositAmount,
      depositMonths,
      depositExtracted: Boolean(depositAmtMatch || depositModeMatch),
      leaseTermMonths: parseNumToken(termMatch?.[1], 12),
      termExtracted: Boolean(termMatch),
      electricRate: electricMatch ? Number(electricMatch[1]) : 1.35,
      electricExtracted: Boolean(electricMatch),
      waterRate: waterMatch ? Number(waterMatch[1]) : 8,
      penaltyMonths: parseNumToken(penMonthMatch?.[1], 2),
      penaltyRemainPct: parseNumToken(penPctMatch?.[1], 30)
    };
  }

  const payMatch = source.match(/(?:基础)?月薪(?:为|：|:)?(?:人民币)?\s*(\d+(?:\.\d+)?)\s*元/);
  const probationMatch = source.match(/试用期(?:为|：|:)?\s*(\d+|[一二三四五六])\s*个月/);
  const probationRateMatch = source.match(/试用期工资按[^。\n]*?(\d+)%/);
  const perfPctMatch = source.match(/(?:月度薪资中|工资中)\s*(\d+)%[^。\n]*绩效/);
  const trainPenMatch = source.match(/(?:培训费|违约金)[^。\n]*?(?:共计)?\s*(\d+(?:\.\d+)?)\s*元/);
  const nonCompeteMatch = source.match(/竞业[^。\n]*?违约金\s*(\d+(?:\.\d+)?)\s*元|不得进入[^。\n]*?违约金\s*(\d+(?:\.\d+)?)\s*元/);

  return {
    monthlyPay: parseNumToken(payMatch?.[1], 4500),
    payExtracted: Boolean(payMatch),
    probationMonths: parseNumToken(probationMatch?.[1], 6),
    probationExtracted: Boolean(probationMatch),
    probationRatePct: parseNumToken(probationRateMatch?.[1], 60),
    perfSharePct: parseNumToken(perfPctMatch?.[1], 40),
    trainingPenalty: parseNumToken(trainPenMatch?.[1], 12000),
    trainingExtracted: Boolean(trainPenMatch),
    nonCompetePenalty: parseNumToken(nonCompeteMatch?.[1] || nonCompeteMatch?.[2], 50000),
    nonCompeteExtracted: Boolean(nonCompeteMatch)
  };
}

const SCENARIO_CATALOG = {
  lease: [
    {
      id: 'early_exit',
      title: '中途换实习/工作，提前退租',
      shortLabel: '提前退租',
      description: '模拟租住一段时间后因实习调动、考研或换城市必须提前解约。',
      sliderLabel: '已在房屋居住月数',
      sliderMin: 1,
      sliderMax: 11,
      sliderDefault: 4,
      sliderUnit: '个月'
    },
    {
      id: 'utility_overcharge',
      title: '住满一年隐性水电与旧家电维修',
      shortLabel: '水电与维修',
      description: '模拟按商水商电加价结算、承担物业费，并遇到一次老旧家电自然损坏。',
      sliderLabel: '月均用电量（空调季均值）',
      sliderMin: 150,
      sliderMax: 600,
      sliderDefault: 320,
      sliderUnit: '度/月'
    },
    {
      id: 'deposit_deduction',
      title: '合同到期退房，遭遇押金克扣',
      shortLabel: '退房克扣押金',
      description: '模拟退房时因缺少交接清单与自然损耗免责，房东以墙面痕迹/卫生为由扣押金。',
      sliderLabel: '房东主张克扣押金比例',
      sliderMin: 30,
      sliderMax: 100,
      sliderDefault: 80,
      sliderUnit: '%'
    },
    {
      id: 'midterm_rent_hike',
      title: '租期内房东借行情突然涨租',
      shortLabel: '中途单方涨租',
      description: '模拟租期过半时房东援引“提前7日调租”条款要求涨价，否则被迫搬家。',
      sliderLabel: '房东要求单方涨租幅度',
      sliderMin: 10,
      sliderMax: 30,
      sliderDefault: 15,
      sliderUnit: '%'
    }
  ],
  internship: [
    {
      id: 'early_resign_penalty',
      title: '干满数月拿到更好 Offer 主动离职',
      shortLabel: '主动离职赔款',
      description: '模拟在协议期内提出离职时，企业援引“培训费/带教违约金”强扣末月工资并索赔。',
      sliderLabel: '已入职工作月数',
      sliderMin: 1,
      sliderMax: 10,
      sliderDefault: 3,
      sliderUnit: '个月'
    },
    {
      id: 'probation_dismissal',
      title: '试用期被主管“主观不合适”突袭辞退',
      shortLabel: '试用期突袭辞退',
      description: '模拟在超长打折试用期内被无故辞退，对比薪资折损与依法应得权益差额。',
      sliderLabel: '被辞退时已工作月数',
      sliderMin: 1,
      sliderMax: 6,
      sliderDefault: 4,
      sliderUnit: '个月'
    },
    {
      id: 'overtime_and_perf',
      title: '高频无偿加班 + 浮动绩效被任意打折',
      shortLabel: '加班与绩效克扣',
      description: '模拟连续 3 个月高强度加班不给加班费/调休，且 40% 绩效被主管主观克扣一半。',
      sliderLabel: '月均无偿加班时长',
      sliderMin: 10,
      sliderMax: 60,
      sliderDefault: 28,
      sliderUnit: '小时/月'
    },
    {
      id: 'non_compete_trap',
      title: '离职跳槽同行业，触发无补偿竞业索赔',
      shortLabel: '霸王竞业陷阱',
      description: '模拟离职后进入本专业相关企业时，面临高额无补偿竞业违约金威慑。',
      sliderLabel: '协议约定竞业限制期限',
      sliderMin: 6,
      sliderMax: 24,
      sliderDefault: 12,
      sliderUnit: '个月'
    }
  ]
};

function runScenarioSimulation(type, scenarioId, params, sliderValue) {
  const val = Number(sliderValue);

  if (type === 'lease') {
    const rent = Number(params.monthlyRent) || 3200;
    const deposit = Number(params.depositAmount) || rent * 2;
    const term = Number(params.leaseTermMonths) || 12;

    if (scenarioId === 'early_exit') {
      const lived = Math.min(Math.max(1, val), Math.max(2, term - 1));
      const remainMonths = Math.max(1, term - lived);
      const depositLost = deposit;
      const penByMonths = rent * (Number(params.penaltyMonths) || 2);
      const penByRemain = Math.round(rent * remainMonths * ((Number(params.penaltyRemainPct) || 30) / 100));
      const extraPenalty = Math.max(penByMonths, penByRemain);
      const totalOriginal = depositLost + extraPenalty;
      const revisedCost = 300;
      const fallbackCapCost = rent;
      return {
        scenarioTitle: `租满 ${lived} 个月后提前退租（剩余 ${remainMonths} 个月）`,
        originalTotal: totalOriginal,
        revisedTotal: revisedCost,
        savedAmount: Math.max(0, totalOriginal - revisedCost),
        note: `按原合同既没收押金 ¥${depositLost.toLocaleString()}，又因禁止转租须另赔违约金 ¥${extraPenalty.toLocaleString()}。按建议修订后，自行找合格下家无缝转租仅需 ¥300 交接费；即便未找到下家，总赔偿也封顶为 1 个月租金（¥${fallbackCapCost.toLocaleString()}），至少少亏 ¥${Math.max(0, totalOriginal - fallbackCapCost).toLocaleString()}。`,
        breakdown: [
          { label: '押金全额没收', original: depositLost, revised: 0 },
          { label: '额外解约违约金', original: extraPenalty, revised: 0 },
          { label: '转租/更名合理交接费', original: 0, revised: revisedCost }
        ]
      };
    }

    if (scenarioId === 'utility_overcharge') {
      const kwhPerMonth = val;
      const elecRate = Number(params.electricRate) || 1.35;
      const civilElecRate = 0.56;
      const annualElecPremium = Math.round(Math.max(0, elecRate - civilElecRate) * kwhPerMonth * 12);
      const waterRate = Number(params.waterRate) || 8;
      const annualWaterPremium = Math.round(Math.max(0, waterRate - 3.5) * 6 * 12);
      const annualPropertyFee = 1800;
      const repairRisk = 1200;
      const totalOriginal = annualElecPremium + annualWaterPremium + annualPropertyFee + repairRisk;
      const revisedCost = 0;
      return {
        scenarioTitle: `按月均用电 ${kwhPerMonth} 度住满 1 年的隐性账单`,
        originalTotal: totalOriginal,
        revisedTotal: revisedCost,
        savedAmount: totalOriginal,
        note: `民用住宅电价约 ¥0.56/度、水价约 ¥3.5/吨。原合同加价至 ¥${elecRate}/度 并转嫁物业、电梯维护与家电老化维修，一年悄悄多花 ¥${totalOriginal.toLocaleString()}（折合变相涨租 ¥${Math.round(totalOriginal / 12)}/月）。`,
        breakdown: [
          { label: '电费加价年度溢价', original: annualElecPremium, revised: 0 },
          { label: '水费加价年度溢价', original: annualWaterPremium, revised: 0 },
          { label: '转嫁物业与电梯维护费', original: annualPropertyFee, revised: 0 },
          { label: '旧家电/管线老化维修风险', original: repairRisk, revised: 0 }
        ]
      };
    }

    if (scenarioId === 'deposit_deduction') {
      const ratio = val / 100;
      const deducted = Math.round(deposit * ratio);
      const cleanFeeClaim = 400;
      const totalOriginal = deducted + cleanFeeClaim;
      const revisedCost = 150;
      return {
        scenarioTitle: `退房验收时对方主张扣除 ${val}% 押金`,
        originalTotal: totalOriginal,
        revisedTotal: revisedCost,
        savedAmount: Math.max(0, totalOriginal - revisedCost),
        note: `缺少《交接清单》与“自然损耗免责”时，房东/中介极易借墙面痕迹或 45 天拖延扣留押金。补齐清单拍照留证并约定 7 日退还后，仅需正常打扫即可守住全部押金。`,
        breakdown: [
          { label: '以磨损/不满意为由克扣押金', original: deducted, revised: 0 },
          { label: '退房清洁/杂项扣费', original: cleanFeeClaim, revised: revisedCost }
        ]
      };
    }

    const hikePct = val / 100;
    const remainHalf = Math.max(3, Math.floor(term / 2));
    const extraRent = Math.round(rent * hikePct * remainHalf);
    const forcedMoveCost = 1500;
    const totalOriginal = extraRent + forcedMoveCost;
    return {
      scenarioTitle: `租期过半遭遇单方涨租 ${val}%（剩余 ${remainHalf} 个月）`,
      originalTotal: totalOriginal,
      revisedTotal: 0,
      savedAmount: totalOriginal,
      note: `接受涨租将多付 ¥${extraRent.toLocaleString()}，不接受则面临重新找房与搬家中介折损约 ¥${forcedMoveCost.toLocaleString()}。修订为“租期内租金锁定不变”可将此风险归零。`,
      breakdown: [
        { label: '剩余租期被迫多付租金', original: extraRent, revised: 0 },
        { label: '拒绝涨租导致的搬家/时间折损', original: forcedMoveCost, revised: 0 }
      ]
    };
  }

  const pay = Number(params.monthlyPay) || 4500;
  const probMonths = Number(params.probationMonths) || 6;
  const probRate = (Number(params.probationRatePct) || 60) / 100;
  const perfPct = (Number(params.perfSharePct) || 40) / 100;
  const trainPenalty = Number(params.trainingPenalty) || 12000;
  const nonCompetePenalty = Number(params.nonCompetePenalty) || 50000;

  if (scenarioId === 'early_resign_penalty') {
    const worked = val;
    const salaryHeld = Math.round(pay * probRate);
    const extraClaim = Math.max(0, trainPenalty - salaryHeld);
    const totalOriginal = salaryHeld + extraClaim;
    return {
      scenarioTitle: `入职 ${worked} 个月后拿到更优 Offer 主动离职`,
      originalTotal: totalOriginal,
      revisedTotal: 0,
      savedAmount: totalOriginal,
      note: `原合同借口“岗前培训费与招聘成本”索赔 ¥${trainPenalty.toLocaleString()} 并强扣最后一个月薪资。依据《劳动合同法》第 25 条删除该非法违约金后，提前书面通知离职无需赔付一分钱，且已出勤工资全额结清。`,
      breakdown: [
        { label: '强行扣抵最后一个月应发薪资', original: salaryHeld, revised: 0 },
        { label: '另行追偿的“培训/招聘违约金”', original: extraClaim, revised: 0 }
      ]
    };
  }

  if (scenarioId === 'probation_dismissal') {
    const worked = Math.min(val, probMonths);
    const actualEarned = Math.round(pay * probRate * worked);
    const legalEarned = Math.round(
      Math.min(worked, 2) * pay * 0.8 + Math.max(0, worked - 2) * pay
    );
    const wageGap = Math.max(0, legalEarned - actualEarned);
    const illegalDismissComp = pay;
    const totalOriginal = wageGap + illegalDismissComp;
    return {
      scenarioTitle: `在超长试用期第 ${worked} 个月被“主观不合适”突然辞退`,
      originalTotal: totalOriginal,
      revisedTotal: 0,
      savedAmount: totalOriginal,
      note: `1 年期合同法定试用期上限 2 个月且薪资不低于 80%。按原合同 6 折打折发薪 ${worked} 个月已少发 ¥${wageGap.toLocaleString()}，加之“主观评价无偿辞退”让你白白损失至少 ¥${illegalDismissComp.toLocaleString()} 法定解除补偿。`,
      breakdown: [
        { label: '违法超长/低薪试用期薪资差额', original: wageGap, revised: 0 },
        { label: '无客观依据突袭辞退损失的补偿金', original: illegalDismissComp, revised: 0 }
      ]
    };
  }

  if (scenarioId === 'overtime_and_perf') {
    const otHours = val;
    const monthsWindow = 3;
    const hourlyRate = pay / 174;
    const unpaidOtValue = Math.round(hourlyRate * 1.5 * otHours * monthsWindow);
    const arbitraryPerfCut = Math.round(pay * perfPct * 0.5 * monthsWindow);
    const totalOriginal = unpaidOtValue + arbitraryPerfCut;
    const revisedRisk = Math.round(pay * 0.15 * 0.2 * monthsWindow);
    return {
      scenarioTitle: `连续 3 个月平均每月无偿加班 ${otHours} 小时 + 绩效主观打折`,
      originalTotal: totalOriginal,
      revisedTotal: revisedRisk,
      savedAmount: Math.max(0, totalOriginal - revisedRisk),
      note: `按法定 1.5 倍工作日加班折算，每月白干 ${otHours} 小时一季度即隐性损失 ¥${unpaidOtValue.toLocaleString()}；再叠加 40% 无标准绩效被随意腰斩，3 个月直接少拿 ¥${totalOriginal.toLocaleString()}。`,
      breakdown: [
        { label: '3 个月无偿加班对应法定价值', original: unpaidOtValue, revised: 0 },
        { label: '模糊浮动绩效被主观克扣损失', original: arbitraryPerfCut, revised: revisedRisk }
      ]
    };
  }

  const ncMonths = val;
  const missingComp = Math.round(pay * 0.3 * ncMonths);
  const totalOriginal = nonCompetePenalty;
  return {
    scenarioTitle: `离职后 ${ncMonths} 个月内跳槽同行业触发竞业条款`,
    originalTotal: totalOriginal,
    revisedTotal: 0,
    savedAmount: totalOriginal,
    note: `原协议不付一分钱竞业补偿（依法 ${ncMonths} 个月至少应补偿 ¥${missingComp.toLocaleString()}），却设定高达 ¥${nonCompetePenalty.toLocaleString()} 的单方违约金。删除普通岗位竞业条款后，离职求职零障碍、违约风险直接清零。`,
    breakdown: [
      { label: '同行业求职面临的违约金索赔敞口', original: nonCompetePenalty, revised: 0 },
      { label: '企业规避未付的法定最低竞业补偿参考', original: missingComp, revised: 0 }
    ]
  };
}

function renderComparisonSvg(simResult) {
  const maxVal = Math.max(simResult.originalTotal, simResult.revisedTotal, 500);
  const origWidth = Math.max(8, Math.round((simResult.originalTotal / maxVal) * 100));
  const revWidth = simResult.revisedTotal === 0 ? 2 : Math.max(6, Math.round((simResult.revisedTotal / maxVal) * 100));

  return `
    <div class="sim-chart" role="img" aria-label="原合同损失与修订后风险对比图">
      <div class="sim-bar-row">
        <div class="sim-bar-head">
          <span class="sim-bar-label">按原合同签约潜在损失</span>
          <span class="sim-bar-amount sim-bar-amount--danger">¥${simResult.originalTotal.toLocaleString()}</span>
        </div>
        <div class="sim-bar-track">
          <div class="sim-bar-fill sim-bar-fill--danger" style="transform: scaleX(${(origWidth / 100).toFixed(3)})"></div>
        </div>
      </div>
      <div class="sim-bar-row">
        <div class="sim-bar-head">
          <span class="sim-bar-label">按建议修订后风险敞口</span>
          <span class="sim-bar-amount sim-bar-amount--safe">¥${simResult.revisedTotal.toLocaleString()}</span>
        </div>
        <div class="sim-bar-track">
          <div class="sim-bar-fill sim-bar-fill--safe" style="transform: scaleX(${(revWidth / 100).toFixed(3)})"></div>
        </div>
      </div>
    </div>
  `;
}

  CL.extractContractParams = extractContractParams;
  CL.SCENARIO_CATALOG = SCENARIO_CATALOG;
  CL.runScenarioSimulation = runScenarioSimulation;
  CL.renderComparisonSvg = renderComparisonSvg;
})(window.ClauseLens = window.ClauseLens || {});
