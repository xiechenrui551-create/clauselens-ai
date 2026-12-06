(function (CL) {
  'use strict';

// ClauseLens — 可选 BYOK OpenAI 兼容大模型客户端（纯浏览器本地配置，支持优雅离线回退）

const STORAGE_KEY = 'clauselens_llm_config_v1';

function loadLlmConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' };
    const parsed = JSON.parse(raw);
    return {
      baseUrl: parsed.baseUrl || 'https://api.openai.com/v1',
      apiKey: parsed.apiKey || '',
      model: parsed.model || 'gpt-4o-mini'
    };
  } catch {
    return { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' };
  }
}

function saveLlmConfig(config) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota issues in private browsing
  }
}

function isLlmConfigured(config) {
  return Boolean(config && config.apiKey && config.apiKey.trim().length >= 8 && config.baseUrl);
}

async function callChatCompletion(config, messages, temperature = 0.35) {
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`
    },
    body: JSON.stringify({
      model: config.model || 'gpt-4o-mini',
      temperature,
      messages
    })
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`接口返回 ${resp.status}${errText ? `：${errText.slice(0, 120)}` : ''}`);
  }

  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('模型未返回有效文本内容');
  return content.trim();
}

async function runDeepLlmAudit(config, analysis) {
  const existingTitles = analysis.findings.map((f) => f.title).join('；') || '无';
  const prompt = [
    `你是一位擅长中国《民法典》与《劳动合同法》的青年维权法律顾问。请审阅以下${analysis.typeLabel}原文，重点补充本地规则引擎尚未覆盖的隐蔽陷阱、模糊表述或个性化谈判策略。`,
    `本地引擎已识别风险：${existingTitles}。`,
    `请用简洁清晰的中文输出 3 个部分（总字数控制在 350 字以内，不要使用 Markdown 标题符号 #）：`,
    `1. 补充隐蔽隐患（指出 1–2 个容易忽略的实务细节）`,
    `2. 签约前必查证据清单（给出 2–3 项现场核验动作）`,
    `3. 最优谈判推进顺序（告诉用户先谈哪条最容易成功）`,
    `\n合同原文：\n${analysis.text.slice(0, 3500)}`
  ].join('\n');

  return callChatCompletion(
    config,
    [
      { role: 'system', content: '你是务实、精准、面向中国大学生与职场新人的合同审阅顾问。' },
      { role: 'user', content: prompt }
    ],
    0.3
  );
}

async function runLlmSparringTurn(config, type, history, userMessage) {
  const roleDesc =
    type === 'lease'
      ? '你现在扮演一位精明、爱用“大家都是这么签的/这是中介统一模板”来搪塞的房东或房屋代理。请用贴近现实微信沟通的口吻回应租客的修改请求（每次回复 40–80 字）。如果对方有理有据且给出了现实折中方案，可以逐步让步。'
      : '你现在扮演一位精明、常说“这是公司法务统一模板/只是走个形式”的企业 HR。请用贴近现实职场微信沟通的口吻回应求职者的合同修改请求（每次回复 40–80 字）。如果对方引用清晰法规并提出补充确认函等可行折中方案，可以逐步松口。';

  const messages = [
    {
      role: 'system',
      content: `${roleDesc}\n你必须严格按以下 JSON 格式返回，不要输出其他任何字符：{"reply":"对手回复内容","coachTip":"给用户的下一步谈判策略点评（40-70字）"}`
    },
    ...history.slice(-6).map((item) => ({
      role: item.sender === 'user' ? 'user' : 'assistant',
      content: item.sender === 'user' ? item.text : JSON.stringify({ reply: item.text, coachTip: item.coachTip || '' })
    })),
    { role: 'user', content: userMessage }
  ];

  const raw = await callChatCompletion(config, messages, 0.55);
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
    if (parsed.reply) {
      return {
        reply: String(parsed.reply),
        coachTip: String(parsed.coachTip || '继续保持温和而坚定的语气，把协商一致的要点落到书面或微信确认中。')
      };
    }
  } catch {
    // fall through
  }
  return {
    reply: raw.slice(0, 140),
    coachTip: '建议抓住对方话里的松口空间，提出具体可落地的文字修订方案。'
  };
}

  CL.loadLlmConfig = loadLlmConfig;
  CL.saveLlmConfig = saveLlmConfig;
  CL.isLlmConfigured = isLlmConfigured;
  CL.runDeepLlmAudit = runDeepLlmAudit;
  CL.runLlmSparringTurn = runLlmSparringTurn;
})(window.ClauseLens = window.ClauseLens || {});
