/* Journal workbench: local evidence → human review → saved original plan.
   Drafts stay in this page's memory. Nothing is sent to an external model. */
(() => {
  const el = id => document.getElementById(id);
  const esc = escapeHtml;
  const questions = [
    ['q1_reason', '研究這家公司的理由'], ['q2_growth_from', '成長來源與後續驗證'],
    ['q3_market_view', '市場目前的預期'], ['q4_my_edge', '我的看法或研究優勢'],
    ['q5_priced_in', '價格反映了多少成長'], ['q6_catalyst', '下一個追蹤事件'],
    ['q7_wrong_signal', '判斷失效的訊號'],
  ];
  /* 七段為可展開列：標題列顯示編號、標題與狀態；展開後是草稿預覽與「補充或修正」。 */
  el('assistant-questions').innerHTML = questions.map(([key, label], i) => `
    <section class="journal-question" aria-labelledby="label-${key}">
      <details ${i === 0 ? 'open' : ''}><summary class="journal-question-head"><span class="journal-q-no num" aria-hidden="true">${i + 1}</span><h3 id="label-${key}"><span class="sr-only">${i + 1}. </span>${label}</h3><span id="state-${key}" class="muted journal-small">尚未整理</span></summary>
      <div class="journal-question-body"><p id="preview-${key}" class="muted">整理草稿後可直接檢視，也可以自行補充。</p>
      <label for="pl-${key}">補充或修正<span class="sr-only">：${label}</span></label><textarea id="pl-${key}" rows="3"></textarea></div></details>
    </section>`).join('');
  let draft = null, autoValues = {}, draftGeneration = 0, positionGeneration = 0;
  let plans = [], saving = false, position = null, baseline = '', savedPlanId = null;
  /* 帳戶風險：本金與單筆風險預設取自最近一份計畫的快照（伺服器端、依帳號隔離）。 */
  let riskInfo = null, riskDefaults = {account_capital: '', risk_pct: ''};
  const statusLabel = value => ({open:'進行中', closed:'已結案', cancelled:'已取消'}[value] || value);
  const values = () => Object.fromEntries([...document.querySelectorAll('[id^="pl-"]')].map(field => [field.id.slice(3), field.type === 'number' ? (field.value === '' ? null : Number(field.value)) : field.value.trim()]));
  const fingerprint = () => JSON.stringify(values());
  const dirty = () => fingerprint() !== baseline;
  function markDirty() {
    el('draft-state').textContent = dirty() ? '尚未儲存' : '已儲存／未修改';
  }
  function updateQuestion(key) {
    const text = el(`pl-${key}`).value.trim();
    el(`preview-${key}`).textContent = text || '尚未記錄，可保留空白或補充。';
    el(`preview-${key}`).className = text ? '' : 'muted';
    el(`state-${key}`).textContent = text.startsWith('待查證：') ? '待查證' : text ? '已記錄，待你確認' : '未記錄';
    el(`state-${key}`).className = (text.startsWith('待查證：') ? 'warn' : 'muted') + ' journal-small';
    const done = questions.filter(([k]) => el(`pl-${k}`).value.trim()).length;
    el('draft-progress').textContent = `${done}／${questions.length} 段已整理`;
  }
  document.querySelectorAll('[id^="pl-"]').forEach(field => {
    field.addEventListener('input', () => {
      el('assistant-reviewed').checked = false;
      if (questions.some(([key]) => `pl-${key}` === field.id)) updateQuestion(field.id.slice(3));
      markDirty();
    });
    field.addEventListener('change', markDirty);
  });
  el('pl-stock_id').addEventListener('input', () => {
    draftGeneration++;
    el('btn-draft').disabled = false;
    el('btn-draft').textContent = '整理證據與計畫草稿';
    if (draft && draft.stock_id !== el('pl-stock_id').value.trim()) el('assistant-status').textContent = '股票代號已變更。原草稿先保留；請開始另一份計畫，避免混用不同股票的理由。';
  });
  el('assistant-focus').addEventListener('change', () => { el('assistant-reviewed').checked = false; el('assistant-status').textContent = '研究方向已變更，請重新整理草稿；你修改過的文字會保留。'; });
  window.addEventListener('beforeunload', event => { if (dirty()) { event.preventDefault(); event.returnValue = ''; } });

  async function prepareDraft() {
    const sid = el('pl-stock_id').value.trim();
    if (!sid) { el('assistant-status').textContent = '請先輸入股票代號。'; el('pl-stock_id').focus(); return; }
    if (draft && draft.stock_id !== sid) { el('assistant-status').textContent = '請先按「開始另一份計畫」，確認清除原草稿後再整理不同股票。'; return; }
    const generation = ++draftGeneration, focus = el('assistant-focus').value;
    el('btn-draft').disabled = true; el('btn-draft').textContent = '正在整理資料…';
    el('assistant-status').textContent = '正在讀取現有資料並整理證據，尚未儲存計畫。';
    try {
      const next = await api(`/api/journal/draft-plan/${encodeURIComponent(sid)}?focus=${encodeURIComponent(focus)}`);
      if (generation !== draftGeneration || sid !== el('pl-stock_id').value.trim() || focus !== el('assistant-focus').value) return;
      let preserved = 0;
      for (const key of [...questions.map(([key]) => key), 'entry_price', 'stop_price']) {
        const field = el(`pl-${key}`);
        if (field.value.trim() && field.value !== autoValues[key]) { preserved++; continue; }
        field.value = next[key] ?? '';
        autoValues[key] = field.value;
      }
      draft = next;
      el('assistant-reviewed').checked = false;
      questions.forEach(([key]) => updateQuestion(key));
      el('assistant-evidence').hidden = false;
      el('evidence-asof').textContent = `${sid} ${next.name} · 整理於 ${new Date(next.generated_at).toLocaleString('zh-TW')}；各資料日期如下。`;
      el('evidence-facts').innerHTML = next.evidence.map(f => `<div><dt>${esc(f.label)} <span class="muted">${esc(f.as_of || '日期未提供')}</span></dt><dd>${esc(f.value)}<small>${esc(f.source)}</small></dd></div>`).join('') || '<p class="muted">尚無足夠資料；草稿已將缺口標示為待查證。</p>';
      el('evidence-warnings').innerHTML = next.warnings.length ? `<p class="warn">目前警訊：${next.warnings.map(esc).join('；')}</p>` : '<p class="muted">未偵測到現有規則的警訊，不代表沒有風險。</p>';
      el('price-note').textContent = `${next.price_note}${next.quote_date ? ` 收盤日期：${next.quote_date}。` : ''}`;
      el('assistant-status').textContent = `已整理七項草稿。${preserved ? `保留 ${preserved} 個你已輸入或修改的欄位。` : ''}檢視後只需修正需要補充的內容，並確認風險設定。`;
      markDirty(); calcPosition();
    } catch (error) {
      if (generation === draftGeneration) el('assistant-status').textContent = `草稿尚未整理：${error.message}。原輸入已保留，可重試或自行填寫。`;
    } finally {
      if (generation === draftGeneration) { el('btn-draft').disabled = false; el('btn-draft').textContent = '重新整理證據與草稿'; }
    }
  }
  el('btn-draft').addEventListener('click', prepareDraft);
  el('pl-stock_id').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); prepareDraft(); }
  });
  el('btn-reset-plan').addEventListener('click', () => {
    if (dirty() && !confirm('清除這份尚未儲存的計畫，開始另一份？')) return;
    draftGeneration++; draft = null; autoValues = {}; position = null; savedPlanId = null;
    document.querySelectorAll('[id^="pl-"]').forEach(field => { field.value = field.id === 'pl-horizon' ? 'swing' : ''; });
    applyRiskDefaults();
    el('assistant-focus').value = 'observe'; el('assistant-reviewed').checked = false;
    el('assistant-evidence').hidden = true; el('assistant-status').textContent = ''; el('plan-hint').textContent = '';
    el('btn-draft').disabled = false; el('btn-draft').textContent = '整理證據與計畫草稿';
    questions.forEach(([key]) => updateQuestion(key)); baseline = fingerprint(); markDirty(); calcPosition(); el('pl-stock_id').focus();
  });

  async function calcPosition() {
    const generation = ++positionGeneration, p = values(); position = null;
    const output = el('pos-suggest');
    el('pos-shares').textContent = '— 股';
    if (!(p.entry_price > 0 && p.stop_price > 0 && p.q8_max_loss > 0)) { output.textContent = '填入進場價、停損價與最大虧損後，顯示參考部位。'; return; }
    output.textContent = '正在計算參考部位…';
    try {
      const r = await api('/api/journal/position-size', {method:'POST', body:{entry:p.entry_price, stop:p.stop_price, max_loss:p.q8_max_loss}});
      if (generation !== positionGeneration) return;
      if (r.error) { output.textContent = r.error; return; }
      position = r;
      el('pos-shares').textContent = `${fmt.int(r.max_shares)} 股`;
      output.textContent = `每股風險 ${fmt.num(r.risk_per_share)} 元；最多 ${fmt.int(r.max_shares)} 股（整張 ${fmt.int(r.suggest_lots)} 張），所需資金約 ${fmt.int(r.capital_needed)} 元。`;
    } catch (error) { if (generation === positionGeneration) output.textContent = `參考部位無法計算：${error.message}`; }
  }
  ['pl-entry_price','pl-stop_price','pl-q8_max_loss'].forEach(id => el(id).addEventListener('input', calcPosition));

  /* 最多可虧金額＝本金 × 單筆風險；使用者手動改過就不再覆蓋。 */
  function autoMaxLoss() {
    const p = values(), field = el('pl-q8_max_loss');
    if (field.value.trim() && field.value !== autoValues.q8_max_loss) return;
    field.value = p.account_capital > 0 && p.risk_pct > 0 ? String(Math.round(p.account_capital * p.risk_pct / 100)) : '';
    autoValues.q8_max_loss = field.value;
  }
  function riskBudget() {
    const p = values(), out = el('risk-budget');
    out.className = 'journal-small muted';
    if (!(p.account_capital > 0)) { out.textContent = '填入交易本金後，可換算本筆與全部持倉的風險佔比。'; return; }
    const parts = [];
    if (p.q8_max_loss > 0) parts.push(`本筆可虧 ${fmt.int(p.q8_max_loss)} 元＝本金 ${fmt.pct(p.q8_max_loss / p.account_capital * 100, 2)}`);
    const totals = riskInfo?.totals, limit = riskInfo?.limits?.heat_pct;
    if (totals) {
      const combined = (totals.open_risk + (p.q8_max_loss > 0 ? p.q8_max_loss : 0)) / p.account_capital * 100;
      parts.push(`目前持倉到停損 ${fmt.int(totals.open_risk)} 元，加上本筆共 ${fmt.pct(combined, 2)}（參考上限 ${fmt.pct(limit, 0)}）`);
      if (totals.unknown_risk_count) parts.push(`另有 ${totals.unknown_risk_count} 檔持倉風險未知，未計入`);
      if (combined > limit) out.className = 'journal-small warn';
    }
    out.textContent = parts.join('；') + '。';
  }
  ['pl-account_capital','pl-risk_pct'].forEach(id => el(id).addEventListener('input', () => { autoMaxLoss(); markDirty(); calcPosition(); riskBudget(); }));
  el('pl-q8_max_loss').addEventListener('input', riskBudget);
  function applyRiskDefaults() {
    for (const key of ['account_capital', 'risk_pct']) { el(`pl-${key}`).value = riskDefaults[key]; autoValues[key] = riskDefaults[key]; }
    autoValues.q8_max_loss = undefined; autoMaxLoss(); riskBudget();
  }

  async function loadRisk(capital) {
    const status = el('risk-status');
    try {
      const r = await api(`/api/journal/risk${capital ? `?capital=${encodeURIComponent(capital)}` : ''}`);
      status.replaceChildren();
      if (!capital) {
        riskInfo = r;
        const wasClean = !dirty();
        if (!el('pl-account_capital').value && r.capital) riskDefaults.account_capital = String(r.capital);
        if (!el('pl-risk_pct').value) riskDefaults.risk_pct = String(r.default_risk_pct);
        if (!el('pl-account_capital').value && !el('pl-risk_pct').value) { applyRiskDefaults(); calcPosition(); }
        if (wasClean) baseline = fingerprint();
        markDirty(); riskBudget();
      }
      renderRisk(r);
    } catch (error) { showLoadError(status, '帳戶風險', error, () => loadRisk(capital)); }
  }
  function renderRisk(r) {
    const t = r.totals, L = r.limits;
    el('risk-capital').value = r.capital ?? '';
    el('risk-capital-note').textContent = r.capital
      ? (r.capital_source === 'latest_plan' ? `本金 ${fmt.int(r.capital)} 元，取自最近一份計畫的記錄；可在此改用其他金額試算（不會儲存）。` : `以 ${fmt.int(r.capital)} 元試算，未儲存；新計畫儲存時才會記錄本金。`)
      : '尚未記錄交易本金：儲存計畫時填入本金，或在此輸入金額試算；未填時只顯示金額，不換算比例。';
    el('rk-exposure').textContent = fmt.pct(t.exposure_pct);
    el('rk-mv').textContent = `市值 ${fmt.int(t.market_value)} 元`;
    el('rk-heat').textContent = fmt.pct(t.open_risk_pct, 2);
    el('rk-heat').className = 'v' + (t.open_risk_pct > L.heat_pct ? ' warn' : '');
    el('rk-risk').textContent = `${fmt.int(t.open_risk)} 元 · 參考上限 ${fmt.pct(L.heat_pct, 0)}`;
    el('rk-unknown').textContent = `${t.unknown_risk_count} 檔`;
    el('risk-flags').innerHTML = r.flags.length ? `<ul class="journal-flags">${r.flags.map(f => `<li class="warn">${esc(f)}</li>`).join('')}</ul>` : (r.positions.length ? '<p class="muted journal-small">目前未超過參考上限；這不代表沒有風險。</p>' : '');
    const stateText = {no_stop: '無停損', no_price: '無報價', breached: '已跌破停損'};
    el('risk-table').querySelector('tbody').innerHTML = r.positions.length ? r.positions.map(p => `<tr><td class="l"><a href="stock.html?id=${encodeURIComponent(p.stock_id)}">${esc(p.stock_id)} ${esc(p.name || '')}</a></td><td class="l">${esc(p.industry || '未分類')}</td><td>${fmt.int(p.market_value)}</td><td class="${p.weight_pct > L.single_stock_pct ? 'warn' : ''}">${fmt.pct(p.weight_pct)}</td><td>${p.stop_price != null ? `${fmt.num(p.stop_price)}<small class="muted"> #${p.stop_plan_id}</small>` : '—'}</td><td>${p.risk_to_stop != null ? fmt.int(p.risk_to_stop) : `<span class="warn">${stateText[p.state] || '未知'}</span>`}</td><td>${fmt.pct(p.risk_pct, 2)}</td></tr>`).join('') : '<tr><td colspan="7" class="l muted">尚無實際持倉；記錄成交後顯示曝險與到停損的風險。</td></tr>';
    el('risk-rules').textContent = `停損價取該股最近一份進行中計畫；市價為最近收盤（日期見持倉）。參考上限：單筆 ${fmt.pct(L.default_risk_pct, 0)}、總風險 ${fmt.pct(L.heat_pct, 0)}、單一個股 ${fmt.pct(L.single_stock_pct, 0)}、單一產業 ${fmt.pct(L.industry_pct, 0)}，只提示不擋單。`;
  }
  el('btn-risk-capital').addEventListener('click', () => { const v = Number(el('risk-capital').value); if (v > 0) loadRisk(v); else { toastError('請輸入大於 0 的本金'); el('risk-capital').focus(); } });

  const checkText = {pass: '符合', fail: '未符合', na: '不適用', pending: '待觀察'};
  async function loadDiscipline() {
    const status = el('discipline-status');
    try {
      const d = await api('/api/journal/discipline'), s = d.summary;
      status.replaceChildren();
      el('dc-rate').textContent = fmt.pct(s.compliance_pct);
      el('dc-n').textContent = s.evaluated_checks ? `${s.passed_checks}／${s.evaluated_checks} 項檢查` : '尚無可檢查的關聯成交';
      el('dc-planned').textContent = fmt.pct(s.planned_buy_pct);
      el('dc-buys').textContent = `${s.planned_buys}／${s.buy_trades} 筆買進有關聯計畫`;
      el('discipline-by-check').innerHTML = s.by_check.length ? `<ul class="journal-check-summary">${s.by_check.map(c => `<li><span>${esc(c.label)}</span><span class="num ${c.fail ? 'warn' : ''}">${c.pass}／${c.pass + c.fail}</span></li>`).join('')}</ul>` : '';
      el('discipline-plans').innerHTML = d.plans.length ? d.plans.map(p => `<details class="journal-saved-plan"${p.failed ? ' open' : ''}><summary><span><strong>#${p.plan_id} ${esc(p.stock_id)} ${esc(p.name || '')}</strong><small>${esc((p.created_at || '').slice(0, 10))} · ${statusLabel(p.status)} · ${p.trade_count} 筆成交</small></span><span class="${p.failed ? 'warn' : 'muted'}">${p.failed ? `${p.failed} 項未符合` : '未發現違反'}</span></summary><ul class="journal-checks">${p.checks.map(c => `<li class="check-${c.status}"><strong>${checkText[c.status]}</strong> ${esc(c.label)}<small>${esc(c.detail)}</small></li>`).join('')}</ul></details>`).join('') : '<p class="muted journal-small">記錄成交時選擇「關聯計畫」，這裡才能比對實際執行與原始計畫。</p>';
      el('discipline-unplanned').innerHTML = d.unplanned_buys.length ? `<p class="warn journal-small">沒有關聯計畫的買進 ${d.unplanned_buys.length} 筆：${d.unplanned_buys.slice(0, 8).map(t => `${esc(t.date)} ${esc(t.stock_id)} ${fmt.int(t.shares)} 股`).join('、')}${d.unplanned_buys.length > 8 ? '…' : ''}</p>` : '';
      el('discipline-rules').textContent = `判斷依據：${d.rules.basis}。追價容忍 +${d.rules.entry_tolerance_pct}%；收盤跌破停損後 ${d.rules.stop_grace_sessions} 個交易日內應出場，期限未到列為待觀察；「不適用」不計入遵守率。`;
    } catch (error) { showLoadError(status, '紀律檢查', error, loadDiscipline); }
  }

  el('btn-save-plan').addEventListener('click', async () => {
    if (saving) return;
    if (savedPlanId && !dirty()) { el('plan-hint').textContent = `相同內容已儲存為計畫 #${savedPlanId}，可在下方回看；開始另一份時請先重設草稿。`; return; }
    const payload = values();
    if (!payload.stock_id) { el('plan-hint').textContent = '請先填股票代號。'; el('pl-stock_id').focus(); return; }
    if (draft && (draft.stock_id !== payload.stock_id || draft.focus !== el('assistant-focus').value)) { el('plan-hint').textContent = '股票或研究方向已變更，請先重新整理或開始另一份計畫。'; return; }
    if (!el('assistant-reviewed').checked) { el('plan-hint').textContent = '請先檢視內容，再勾選確認；可以保留待查證項目。'; el('assistant-reviewed').focus(); return; }
    payload.position_shares = position?.suggest_shares ?? null;
    saving = true; const button = el('btn-save-plan'); button.disabled = true; button.textContent = '正在儲存…';
    const savedFingerprint = fingerprint();
    try {
      const r = await api('/api/journal/plans',{method:'POST',body:payload});
      baseline = savedFingerprint; savedPlanId = r.id; markDirty();
      el('plan-hint').textContent = `計畫 #${r.id} 已儲存。${r.missing.length ? `另有 ${r.missing.length} 項尚未記錄。` : '七項理由及風險金額已記錄；待查證不等於已驗證。'}可在下方展開回看原始內容。${dirty() ? '你之後的修改尚未儲存。' : ''}`;
      if (payload.account_capital) riskDefaults = {account_capital: String(payload.account_capital), risk_pct: payload.risk_pct != null ? String(payload.risk_pct) : riskDefaults.risk_pct};
      el('plan-status-filter').value = 'open'; selectRecordTab(el('jtab-plans')); await loadPlans(r.id); loadRisk(); loadDiscipline();
    } catch(error) { el('plan-hint').textContent = `計畫未儲存：${error.message}。輸入仍保留，可重試。`; }
    finally { saving = false; button.disabled = false; button.textContent = '儲存研究計畫'; }
  });

  function readback(plan) {
    return `<dl class="journal-plan-meta"><div><dt>進場價</dt><dd>${fmt.num(plan.entry_price)}</dd></div><div><dt>停損價</dt><dd>${fmt.num(plan.stop_price)}</dd></div><div><dt>最大虧損</dt><dd>${fmt.int(plan.q8_max_loss)} 元</dd></div><div><dt>目標價</dt><dd>${fmt.num(plan.target_price)}</dd></div><div><dt>當時本金</dt><dd>${plan.account_capital != null ? `${fmt.int(plan.account_capital)} 元` : '未記錄'}</dd></div><div><dt>單筆風險</dt><dd>${plan.risk_pct != null ? fmt.pct(plan.risk_pct, 2) : '未記錄'}</dd></div></dl><dl class="journal-original-answers">${questions.map(([key,label],i)=>`<div><dt>${i+1}. ${label}${String(plan[key]||'').startsWith('待查證：')?' <span class="warn">待查證</span>':''}</dt><dd>${esc(plan[key]||'尚未記錄')}</dd></div>`).join('')}</dl><p class="muted journal-small">這是計畫儲存時的內容；不會被今天重新整理的證據改寫。</p>`;
  }
  function showPlans(openId) {
    const filter = el('plan-status-filter').value;
    const visible = plans.filter(p => filter === 'all' || p.status === filter);
    el('plans-list').innerHTML = visible.length ? visible.map(p=>`<details class="journal-saved-plan" data-plan="${p.id}" ${p.id===openId?'open':''}><summary><span><strong>#${p.id} ${esc(p.stock_id)} ${esc(p.name||'')}</strong><small>${esc(p.created_at?.slice(0,10)||'')} · ${statusLabel(p.status)}</small></span><span class="muted">${p.missing.length ? `${p.missing.length} 項未記錄` : '已記錄八項'} · 展開回看</span></summary><div class="journal-plan-content">正在讀取原始計畫…</div><div class="journal-plan-actions"><a href="stock.html?id=${encodeURIComponent(p.stock_id)}">查看個股資料</a><button type="button" class="ghost small" data-status="${p.status==='open'?'closed':'open'}">${p.status==='open'?'將計畫結案':'重新開啟計畫'}</button></div></details>`).join('') : `<p class="muted">${filter==='open'?'尚無進行中的計畫，可先由上方研究助手開始。':'此篩選條件下沒有計畫，可切換為「全部」。'}</p>`;
    el('plans-list').querySelectorAll('details[data-plan]').forEach(details=>{
      let loaded = false;
      async function loadDetail() {
        if (loaded || !details.open) return;
        const content=details.querySelector('.journal-plan-content');
        try { const p=await api(`/api/journal/plans/${details.dataset.plan}`); content.innerHTML=readback(p); loaded=true; }
        catch(error){ content.replaceChildren(); const text=document.createElement('p'); text.textContent=`原始計畫無法讀取：${error.message}`; const retry=document.createElement('button'); retry.type='button'; retry.className='ghost'; retry.textContent='重新讀取計畫';retry.onclick=loadDetail;content.append(text,retry); }
      }
      details.addEventListener('toggle',loadDetail); if(details.open)loadDetail();
      details.querySelector('button[data-status]').addEventListener('click', async event=>{
        const button=event.currentTarget;button.disabled=true;
        try { await api(`/api/journal/plans/${details.dataset.plan}/status`,{method:'POST',body:{status:button.dataset.status}}); await loadPlans(); el('review-title').focus(); toast('計畫狀態已更新；結案計畫仍可切換篩選回看。'); }
        catch(error){toastError(`計畫狀態未更新：${error.message}`);button.disabled=false;}
      });
    });
  }
  async function loadPlans(openId) {
    try {
      plans=await api('/api/journal/plans');
      const selected=el('tr-plan_id').value;
      el('tr-plan_id').innerHTML='<option value="">無</option>'+plans.map(p=>`<option value="${p.id}">#${p.id} ${esc(p.stock_id)} ${esc(p.name||'')} · ${statusLabel(p.status)}</option>`).join('');
      if(plans.some(p=>String(p.id)===selected))el('tr-plan_id').value=selected;
      showPlans(openId);
    } catch(error){ showLoadError(el('plans-list'),'計畫',error,()=>loadPlans()); }
  }
  el('plan-status-filter').addEventListener('change',()=>showPlans());
  /* 紀錄分頁：只切換顯示，四組資料仍在開頁時各自載入。 */
  const recordTabs=[...document.querySelectorAll('#journal-tabs [role="tab"]')];
  function selectRecordTab(tab,focus=false){
    recordTabs.forEach(t=>{const on=t===tab;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1;el(t.getAttribute('aria-controls')).hidden=!on;});
    el('plan-filter-wrap').hidden=tab.id!=='jtab-plans';
    if(focus)tab.focus();
  }
  recordTabs.forEach((tab,i)=>{
    tab.addEventListener('click',()=>selectRecordTab(tab));
    tab.addEventListener('keydown',event=>{
      const next={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:recordTabs.length-1}[event.key];
      if(next===undefined)return; event.preventDefault();
      selectRecordTab(recordTabs[(next+recordTabs.length)%recordTabs.length],true);
    });
  });
  el('link-review').addEventListener('click',()=>selectRecordTab(el('jtab-plans')));
  function showLoadError(container,label,error,retry) {
    container.replaceChildren(); const message=document.createElement('p');message.setAttribute('role','alert');message.textContent=`${label}無法載入：${error.message}`;
    const button=document.createElement('button');button.type='button';button.className='ghost';button.textContent=`重新載入${label}`;button.onclick=retry;container.append(message,button);
  }
  async function loadPerf() {
    try {
      const p=await api('/api/journal/performance');el('performance-status').replaceChildren();
      const hasSample=Number(p.closed_trades)>0;el('journal-performance').hidden=!hasSample;el('journal-perf-empty').hidden=hasSample;
      el('pf-pnl').textContent=fmt.int(p.total_pnl);el('pf-pnl').className='v '+fmt.cls(p.total_pnl);
      el('pf-win').textContent=p.win_rate!=null?fmt.pct(p.win_rate):'—';el('pf-n').textContent=`已平倉 ${p.closed_trades} 筆`;
      el('pf-avg').textContent=`${fmt.int(p.avg_win)} / ${fmt.int(p.avg_loss)}`;el('pf-factor').textContent=p.profit_factor??'—';
    } catch(error){showLoadError(el('performance-status'),'績效',error,loadPerf);}
  }
  async function loadPositions() {
    try {
      const rows=await api('/api/journal/positions');el('positions-status').replaceChildren();
      el('pos-table').querySelector('tbody').innerHTML=rows.length?rows.map(r=>`<tr><td class="l"><a href="stock.html?id=${encodeURIComponent(r.stock_id)}">${esc(r.stock_id)} ${esc(r.name||'')}</a></td><td>${fmt.int(r.shares)}</td><td>${fmt.num(r.avg_cost)}</td><td>${fmt.num(r.last)}</td><td>${fmt.int(r.market_value)}</td><td class="${fmt.cls(r.unrealized)}">${fmt.int(r.unrealized)}</td><td class="${fmt.cls(r.unrealized)}">${fmt.signPct(r.unrealized_pct)}</td></tr>`).join(''):'<tr><td colspan="7" class="l muted">尚無實際持倉紀錄。</td></tr>';
    }catch(error){showLoadError(el('positions-status'),'持倉',error,loadPositions);}
  }
  async function loadTrades() {
    try {
      const rows=await api('/api/journal/trades');el('trades-status').replaceChildren();
      el('trades-table').querySelector('tbody').innerHTML=rows.length?rows.map(t=>`<tr><td class="l">${esc(t.date)}</td><td class="l"><a href="stock.html?id=${encodeURIComponent(t.stock_id)}">${esc(t.stock_id)} ${esc(t.name||'')}</a></td><td>${t.side==='buy'?'買進':'賣出'}</td><td>${fmt.int(t.shares)}</td><td>${fmt.num(t.price)}</td><td>${fmt.int(t.fee)}</td><td>${fmt.int(t.tax)}</td></tr>`).join(''):'<tr><td colspan="7" class="l muted">尚無成交紀錄。</td></tr>';
    }catch(error){showLoadError(el('trades-status'),'成交紀錄',error,loadTrades);}
  }
  el('btn-add-trade').addEventListener('click',async event=>{
    const button=event.currentTarget;if(button.disabled)return;button.disabled=true;
    try {
      await api('/api/journal/trades',{method:'POST',body:{stock_id:el('tr-stock_id').value.trim(),side:el('tr-side').value,date:el('tr-date').value||undefined,shares:Number(el('tr-shares').value),price:Number(el('tr-price').value),plan_id:el('tr-plan_id').value||null}});
      toast('已記錄實際成交');loadTrades();loadPositions();loadPerf();loadRisk();loadDiscipline();
    }catch(error){toastError(`成交未記錄：${error.message}`);}finally{button.disabled=false;}
  });
  const today=new Date();el('tr-date').value=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
  baseline=fingerprint();
  if(qs('plan')){el('pl-stock_id').value=qs('plan');prepareDraft();}
  loadPerf();loadPositions();loadPlans();loadTrades();loadRisk();loadDiscipline();
})();
