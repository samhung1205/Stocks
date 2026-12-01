/* Permanent retirement is separate from archive; the server owns all checks. */
window.openResearchDeletion = async function ({ kind, id, onDeleted }) {
  if (document.getElementById("research-delete-dialog")) return;
  const endpoint = `/api/strategy-lab/${kind === "strategy" ? "strategies" : "portfolios"}/${id}`;
  const type = kind === "strategy" ? "策略" : "投資組合";
  const previousFocus = document.activeElement;
  const dialog = document.createElement("dialog");
  dialog.id = "research-delete-dialog";
  dialog.className = "research-delete-dialog";
  dialog.setAttribute("aria-labelledby", "research-delete-title");
  dialog.innerHTML = `<h2 id="research-delete-title">永久刪除${type}</h2>
    <div id="research-delete-body" aria-live="polite"><p>正在檢查刪除範圍與引用關係…</p></div>
    <p id="research-delete-error" class="research-delete-error" role="alert" hidden></p>
    <div class="research-delete-actions"><button type="button" class="ghost" data-close>取消</button></div>`;
  document.body.append(dialog);
  let busy = false;
  dialog.addEventListener("cancel", e => { if (busy) e.preventDefault(); });
  dialog.addEventListener("close", () => { dialog.remove(); if (previousFocus?.isConnected) previousFocus.focus(); });
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.showModal();
  async function load() {
    dialog.querySelector("#research-delete-body").innerHTML = "<p>正在檢查刪除範圍與引用關係…</p>";
    dialog.querySelector("#research-delete-error").hidden = true;
    dialog.querySelector(":scope > .research-delete-actions").hidden = false;
    try {
      const preview = await api(`${endpoint}/deletion-preview`);
      if (!dialog.isConnected) return;
      const labels = { versions: "歷史版本", runs: "研究紀錄", equity_points: "淨值資料列", trades: "交易資料列", components: "版本元件", rebalances: "再平衡快照" };
      dialog.querySelector("#research-delete-body").innerHTML = `<p class="research-delete-name">${escapeHtml(preview.name)}</p>
        <p>${preview.can_delete ? "將永久刪除此項目及以下資料，無法從介面復原。" : "此項目目前需要保留："}</p>
        ${preview.can_delete ? `<dl class="research-delete-counts">${Object.entries(preview.counts).map(([key, count]) => `<div><dt>${labels[key] || escapeHtml(key)}</dt><dd class="num">${Number(count).toLocaleString("zh-TW")}</dd></div>`).join("")}</dl>
          <p class="muted">只清除此${type}的紀錄；共用行情與其他研究項目會保留。刪除空間可供資料庫重用，檔案大小不一定立即縮小。</p>
          <form id="research-delete-form"><label for="research-delete-name">輸入完整名稱以確認刪除</label><input id="research-delete-name" autocomplete="off" spellcheck="false" required>
          <div class="research-delete-actions"><button type="button" class="ghost" data-close>取消</button><button type="submit" class="research-delete-confirm" disabled>永久刪除</button></div></form>` :
          `<ul class="research-delete-blockers">${preview.blockers.map(message => `<li>${escapeHtml(message)}</li>`).join("")}</ul><p class="muted">封存會保留版本與研究證據，不會自動清除。</p>`}`;
      dialog.querySelector("#research-delete-error").hidden = true;
      const footer = dialog.querySelector(":scope > .research-delete-actions");
      footer.hidden = preview.can_delete;
      footer.querySelector("button").textContent = "關閉";
      if (!preview.can_delete) return;
      const form = dialog.querySelector("form"), input = form.querySelector("input"), submit = form.querySelector('[type="submit"]');
      form.querySelector("[data-close]").onclick = () => dialog.close();
      input.oninput = () => { submit.disabled = input.value !== preview.name; };
      form.onsubmit = async e => {
        e.preventDefault();
        if (busy || input.value !== preview.name) return;
        busy = true;
        dialog.setAttribute("aria-busy", "true");
        dialog.querySelectorAll("button, input").forEach(el => { el.disabled = true; });
        submit.textContent = "刪除中…";
        try {
          await api(`${endpoint}/permanent-delete`, { method: "POST", body: { confirm_name: input.value, preview_token: preview.preview_token } });
        } catch (err) {
          const box = dialog.querySelector("#research-delete-error");
          box.textContent = err.message; box.hidden = false;
          busy = false; dialog.setAttribute("aria-busy", "false");
          dialog.querySelectorAll("button, input").forEach(el => { el.disabled = false; });
          // A stale preview requires a fresh check, never blind resubmission.
          submit.disabled = true; submit.textContent = "請重新檢查";
          input.oninput = null;
          const retry = document.createElement("button"); retry.type = "button"; retry.className = "ghost"; retry.textContent = "重新檢查";
          retry.onclick = load; box.append(" ", retry);
          return;
        }
        busy = false; dialog.close(); toast(`已永久刪除${type}`);
        try { await onDeleted(); } catch { toast("項目已刪除，清單無法重新載入，請重新整理頁面。", 6000); }
      };
      input.focus();
    } catch (err) {
      if (!dialog.isConnected) return;
      const box = dialog.querySelector("#research-delete-error");
      dialog.querySelector("#research-delete-body").textContent = "無法檢查刪除範圍，尚未刪除任何資料。";
      box.textContent = err.message; box.hidden = false;
      const retry = document.createElement("button"); retry.type = "button"; retry.className = "ghost"; retry.textContent = "重試"; retry.onclick = load;
      box.append(" ", retry);
    }
  }
  await load();
};
