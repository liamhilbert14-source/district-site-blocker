const CONFIG = {
  dailyLimitMinutes: 120,
  allowedStartHour: 7,
  allowedEndHour: 21,
  denylistRelaxed: ["example-bad-site.com"]
};

function todayKey() { return new Date().toISOString().slice(0, 10); }

async function getUsage() {
  const key = `usage_${todayKey()}`;
  const data = await chrome.storage.local.get([key]);
  return { key, minutes: data[key] || 0 };
}

async function addMinuteIfActive() {
  const idle = await chrome.idle.queryState(60);
  if (idle !== "active") return;
  const { key, minutes } = await getUsage();
  await chrome.storage.local.set({ [key]: minutes + 1 });
}

function inAllowedHours() {
  const h = new Date().getHours();
  return h >= CONFIG.allowedStartHour && h < CONFIG.allowedEndHour;
}

function buildRules(strict) {
  if (strict) {
    return [{
      id: 1, priority: 1, action: { type: "block" },
      condition: { urlFilter: "|http", resourceTypes: ["main_frame", "sub_frame"] }
    }];
  }
  return CONFIG.denylistRelaxed.map((d, i) => ({
    id: 100 + i, priority: 1, action: { type: "block" },
    condition: {
      regexFilter: `^https?://([a-z0-9-]+\\.)?${d.replace(/\./g, "\\.")}(/|$)`,
      resourceTypes: ["main_frame", "sub_frame"]
    }
  }));
}

async function evaluatePolicy() {
  await addMinuteIfActive();
  const { minutes } = await getUsage();
  const strict = !inAllowedHours() || minutes >= CONFIG.dailyLimitMinutes;

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map(r => r.id),
    addRules: buildRules(strict)
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.alarms.create("tick", { periodInMinutes: 1 });
  await evaluatePolicy();
});

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === "tick") await evaluatePolicy();
});
