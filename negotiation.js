(function (CL) {
  'use strict';

// ClauseLens — 红线 Diff 修订稿合成器、洁净合同生成器与房东/HR 常见推诿拆招库

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildRedlineDiffHtml(analysis, adoptedIds) {
  const { text, findings, missingClauses } = analysis;
  const activeFindings = findings
    .filter((f) => adoptedIds.has(f.id))
    .sort((a, b) => a.start - b.start);

  const activeMissing = missingClauses.filter((m) => adoptedIds.has(m.id));

  if (activeFindings.length === 0 && activeMissing.length === 0) {
    return '<p class="diff-empty">尚未勾选任何修订条目，请在上方勾选建议采纳的修订或补充条款以生成红线对比稿。</p>';
  }

  let cursor = 0;
  let html = '';

  for (const item of activeFindings) {
    if (item.start > cursor) {
      html += escapeHtml(text.slice(cursor, item.start));
    }
    html += `<del class="diff-del" title="原风险条款">${escapeHtml(text.slice(item.start, item.end))}</del>`;
    html += `<ins class="diff-ins" title="建议修订为">${escapeHtml(item.revision)}</ins>`;
    cursor = item.end;
  }

  if (cursor < text.length) {
    html += escapeHtml(text.slice(cursor));
  }

  if (activeMissing.length > 0) {
    html += '\n\n<span class="diff-section-tag">【新增补充保护条款】</span>\n';
    activeMissing.forEach((m, idx) => {
      html += `<ins class="diff-ins diff-ins--block">${idx + 1}. ${escapeHtml(m.clause)}</ins>\n`;
    });
  }

  return `<div class="diff-document">${html.replace(/\n/g, '<br>')}</div>`;
}

function buildCleanRevisedContract(analysis, adoptedIds) {
  const { text, findings, missingClauses } = analysis;
  const activeFindings = findings
    .filter((f) => adoptedIds.has(f.id))
    .sort((a, b) => a.start - b.start);
  const activeMissing = missingClauses.filter((m) => adoptedIds.has(m.id));

  let cursor = 0;
  let out = '';
  for (const item of activeFindings) {
    if (item.start > cursor) {
      out += text.slice(cursor, item.start);
    }
    out += item.revision;
    cursor = item.end;
  }
  if (cursor < text.length) {
    out += text.slice(cursor);
  }

  if (activeMissing.length > 0) {
    out += '\n\n【补充保护条款】\n';
    activeMissing.forEach((m, idx) => {
      out += `${idx + 1}. ${m.clause}\n`;
    });
  }

  return out.trim();
}

const PUSHBACK_CARDS = {
  lease: [
    {
      id: 'pb_lease_1',
      opponentLine: '“大家都是这么签的，这套房子抢手得很，你不签后面还有人排队呢。”',
      subtext: '典型稀缺施压话术。利用租客赶时间、怕错过的焦虑迫使你放弃看清核心违约与押金条款。',
      counterScript: '姐/哥，我也是真心喜欢这房子才想今天定下来，所以才认真看合同不想以后给双方添麻烦。其实租金和租期我都没意见，就改一下自然损耗免责、民水民电和允许找下家转租这三条，改完我马上转账签约。',
      bottomLine: '核心原则：绝不为“催促”签下赔上万元的合同；如果对方连“正常磨损不扣押金”都不肯写，退房时大概率会恶意克扣押金，果断换房反而省大钱。'
    },
    {
      id: 'pb_lease_2',
      opponentLine: '“放心吧，空调热水器坏了我肯定找人给你修，都是小事，没必要专门写进合同。”',
      subtext: '经典口头画饼。口头承诺在合同“微信/口头不作为依据”面前毫无约束力，真坏了往往推诿扯皮。',
      counterScript: '我相信您人很爽快！正因为您本来就打算帮修，咱们在合同空白处手写补一句“非人为老化故障由甲方48小时内维修”再签个字，耽误不了半分钟，以后万一换中介对接也清清楚楚。',
      bottomLine: '防身技巧：若房东坚持不改打印件，可在签约前发微信文字确认“刚口头说好空调冰箱自然老化您负责修，确认一下？”，对方回复“好的”后截屏留存。'
    },
    {
      id: 'pb_lease_3',
      opponentLine: '“电费 1.35 元是物业统一收的商电，整个小区都这样，我也改不了。”',
      subtext: '半真半假。部分公寓确实是商水商电，但大量民宅隔断房其实是二房东私自加价赚差价。',
      counterScript: '明白，那麻烦您把最近两个月国家电网或自来水公司的缴费账单截图发我看一下，只要是按电力公司原始账单实收，我完全配合；如果有额外服务费，咱们不如折算进租金明明白白谈。',
      bottomLine: '防身技巧：签约前直接查物业前台或电表户号确认是民电（约0.55元）还是商电，杜绝隐性月均多花300元。'
    },
    {
      id: 'pb_lease_4',
      opponentLine: '“押金肯定退给你，写 45 天只是公司财务走流程慢，别太计较。”',
      subtext: '拖延陷阱。45 天后你早已搬走甚至离开这座城市，维权成本剧增，对方极易趁机克扣甚至失联。',
      counterScript: '理解公司有财务流程，但 45 天实在太长了，我搬家也要用这笔押金付新房租金。咱们折中一下写“退房交接验房确认无误后 7 个工作日内退还”，这个周期正规财务也完全够走了。',
      bottomLine: '底线红线：押金退还周期坚决不超过 7–10 个工作日，且验收清单必须退房当日双方当场签字确认。'
    }
  ],
  internship: [
    {
      id: 'pb_intern_1',
      opponentLine: '“这是公司法务审定的统一模板，全公司几百号人都这么签，一个字都改不了。”',
      subtext: '最常见的 HR 挡箭牌。但涉及《劳动合同法》强制底线（如超长试用期、违法违约金），大公司更怕合规风险，往往愿意签《补充协议》或单独调整。',
      counterScript: '非常理解法务模板走审批比较麻烦！如果主协议不便大改，咱们可以附一张简短的《补充确认函》或者通过企业邮箱邮件书面确认这三点（2个月试用期、无日常培训违约金、仅限职务作品归属），既不耽误您流程，我入职也更安心。',
      bottomLine: '防身技巧：如果企业连“发邮件书面确认不收 12000 元离职培训费”都断然拒绝，说明公司极可能真打算用该条款卡离职，务必高度警惕！'
    },
    {
      id: 'pb_intern_2',
      opponentLine: '“试用期/实习期大家都不交社保，等转正了公司统一给你补缴，现在不交你到手还能多拿点钱。”',
      subtext: '典型违法省成本话术。“不交社保多发现金”违反强制法条，且一旦出工伤/住院全由个人买单；所谓转正补缴往往落空。',
      counterScript: '谢谢为您帮我考虑现金流，但我家里比较看重医疗和工伤保障。如果是正式试用期，还是请按规定入职当月参保；如果是在校实习阶段无法参保，请公司帮我配置一份保额 50 万以上的商业意外险并把电子保单发我留底，这样对公司和我都更有保障。',
      bottomLine: '底线红线：正式劳动关系试用期必须缴社保；在校实习生必须要求企业购买商业意外险，并坚决删除“人身意外自行负责”免责条款。'
    },
    {
      id: 'pb_intern_3',
      opponentLine: '“竞业限制和 5 万违约金只是例行公事走个形式，普通实习生离职我们从来不会真的去告。”',
      subtext: '风险完全不对称。对方一句“不会告”没有法律效力，一旦团队发生摩擦或你跳槽去竞争对手，对方随时可以拿白纸黑字卡你。',
      counterScript: '既然公司实际上不对基层实习/运营岗位启动竞业限制，那保留一个 5 万元无补偿违约金确实挺让人心里打鼓的。麻烦直接划掉竞业条文，或者明确写上“公司未按月支付不低于 30% 补偿金的，本竞业条款自动失效”，这样最稳妥。',
      bottomLine: '防身技巧：切记“对方说不会执行，那就更有理由删掉”；越是口头说走形式的条款，越要落地书面删除或附加“无补偿即失效”兜底句。'
    },
    {
      id: 'pb_intern_4',
      opponentLine: '“我们互联网公司看重主人翁意识，加班不写加班费，平时表现好年底奖金不会亏待你的。”',
      subtext: '用不确定的远期口头奖金换取确定的当下免费劳动，且“40% 主观绩效”还能随时反向扣钱。',
      counterScript: '我非常愿意在项目关键节点全力配合团队！我只是希望把规则对齐清楚：周末加班是否支持 1:1 调休？另外 40% 绩效占比确实偏高，入职前能不能发我一份书面的绩效评分标准，这样我也知道怎么努力拿高绩效。',
      bottomLine: '底线红线：凡是口头画饼的绩效与奖金，签约前必须要求明确“固定底薪占比”与“书面考核维度”。'
    }
  ]
};

function getOfflineSparringReply(type, userMessage, roundIndex) {
  const msg = (userMessage || '').trim();
  const isLease = type === 'lease';

  if (isLease) {
    if (/押金|磨损|损耗|45天/.test(msg)) {
      return {
        reply: '行吧，正常住久了墙面有点发黄我确实不会扣你钱。那咱们退一步，验收完没问题我 15 个工作日内退给你行不行？7 天有时候我出差怕来不及。',
        coachTip: '对方已经松口承认自然损耗免责，但想拖到 15 个工作日。建议立即锁死成果：同意“10 个工作日内原路退还”，并要求退房当日双方当场签《验房无损确认单》。'
      };
    }
    if (/水电|电费|物业|维修|空调/.test(msg)) {
      return {
        reply: '物业费我来出没问题，但家电维修我怕你们租客乱用弄坏了全赖我头上，这样吧，小修 200 块以内你自己搞定，大件自然坏了我负责行不？',
        coachTip: '这是非常合理的现实折中方案！建议接受“非人为大件及隐蔽管线故障由房东 48 小时内承担，日常易耗品（如灯泡、水龙头垫片）由租客自理”，并追问电费按国家电网原始账单结算。'
      };
    }
    if (/退租|转租|违约金/.test(msg)) {
      return {
        reply: '转租我是怕你随便找个不靠谱的人住进来把房子弄脏了。如果你非要写，我可以同意你找新租客，但必须经过我审核签新合同，而且要扣 500 块手续费。',
        coachTip: '大胜利！你已经成功把“没收双倍押金 + 另赔 2 个月租金”的万元天坑，砍成了“经房东审核同意无缝转租 + 仅付几百元更名交接费”。可顺势把手续费压至 300 元并写明“无正当理由不得拒绝合格承租人”。'
      };
    }
    const fallbacks = [
      {
        reply: '小同学你看得真仔细呀，这模板我以前租给别人都直接签了。你具体最在意哪一两条？只要不过分我都可以商量。',
        coachTip: '对方态度并不强硬，已释放协商信号！建议按优先级集中抛出前 2 个最值钱的诉求：例如先谈“允许找下家转租免重罚”和“自然损耗不扣押金”。'
      },
      {
        reply: '你说的有道理，那咱们把刚刚商量好的这两条用黑笔手写在合同最后一页空白处，双方按个手印行吧？',
        coachTip: '手写补充条款完全有效！注意务必写明“手写补充条款与打印条款冲突时，以手写补充条款为准”，并让双方在修改处签字写日期、拍照留存。'
      }
    ];
    return fallbacks[roundIndex % fallbacks.length];
  }

  if (/试用期|6个月|60%|延长/.test(msg)) {
    return {
      reply: '不好意思刚才发错成三年期的通用模板了。一年期合同按规定确实是 2 个月试用期，但试用期工资公司一般都是 80%，这个我们可以按 80% 改掉，也不能随便延长。',
      coachTip: '直击法条硬伤非常奏效！对方已同意改回 2 个月试用期与 80% 底线薪资。趁热打铁继续核对“离职违约金”和“社保/意外险”条款。'
    };
  }
  if (/违约金|培训|12000|扣薪/.test(msg)) {
    return {
      reply: '那条培训违约金主要是防有些人来干两天就跑路浪费带教精力，你只要踏实干完三个月我们肯定不收的，要不改成“服务不满三个月赔 3000”？',
      coachTip: '警惕假让步！依据《劳动合同法》第 25 条，普通入职带教无论 12000 还是 3000 均属非法违约金。请坚定回应：感谢理解，但按法规日常带教不能设离职违约金，可约定“提前 3 日书面通知做好工作交接”来保障团队平稳过渡。'
    };
  }
  if (/社保|意外险|竞业|加班|绩效/.test(msg)) {
    return {
      reply: '实习期间我们可以给你买商业意外险没问题，竞业条款也可以去掉。但绩效考核标准每个季度业务都在变，确实不好全写死在协议里。',
      coachTip: '已成功拿下商业意外险与删除竞业限制两大红线！针对绩效，建议争取“固定底薪不低于 85%，入职首周由主管通过企业邮件发送当季书面考核目标”。'
    };
  }

  const internFallbacks = [
    {
      reply: '同学你好，我们这边是公司法务统一模板，一般同学都没提这么多修改。你最担心哪一条？我可以帮你跟法务反馈看看能不能出补充说明。',
      coachTip: 'HR 愿意向法务反馈就是积极信号！建议聚焦 3 条不可妥协的红线（试用期合规、删除 12000 元非法违约金、社保/意外险），并提议用“补充确认函或官方邮件确认”降低对方审批成本。'
    },
    {
      reply: '好的，这几点确实合理。我今天下午发一封正式的企业邮箱确认函给你，明确删除离职培训违约金和竞业条款，并写明 2 个月试用期和意外险保额，你看可以吗？',
      coachTip: '谈判圆满达成！记得核对发件人确为企业官方域名邮箱，且包含完整条款表述，将邮件导出 PDF 妥善备份即可安心入职。'
    }
  ];
  return internFallbacks[roundIndex % internFallbacks.length];
}

  CL.buildRedlineDiffHtml = buildRedlineDiffHtml;
  CL.buildCleanRevisedContract = buildCleanRevisedContract;
  CL.PUSHBACK_CARDS = PUSHBACK_CARDS;
  CL.getOfflineSparringReply = getOfflineSparringReply;
})(window.ClauseLens = window.ClauseLens || {});
