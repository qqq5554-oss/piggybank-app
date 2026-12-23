// 前端只透過這幾支函式跟後端溝通，完全不碰資料庫連線細節。
// 家長密碼在需要時由呼叫端傳入，送到後端驗證，不在前端比對。

// 全站密碼：整個網站的存取密碼，跟家長 PIN 分開。驗證成功後
// 存在瀏覽器 localStorage，同裝置之後不用每次重新輸入；每個
// API 呼叫都會自動帶上，後端沒收到正確的值一律拒絕。
const SITE_PIN_KEY = "piggybank_site_pin";
export const getSitePin = () => localStorage.getItem(SITE_PIN_KEY) || "";
export const setSitePin = (pin) => localStorage.setItem(SITE_PIN_KEY, pin);
export const clearSitePin = () => localStorage.removeItem(SITE_PIN_KEY);

export const SITE_PIN_INVALID = "SITE_PIN_INVALID";
const UNAUTHORIZED = SITE_PIN_INVALID;

async function post(action, payload = {}, pin = null) {
  const res = await fetch("/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, pin, sitePin: getSitePin(), payload }),
  });
  const data = await res.json();
  if (res.status === 401 && data.error === "網站密碼錯誤") throw new Error(UNAUTHORIZED);
  if (!res.ok) throw new Error(data.error || "操作失敗");
  return data;
}

export async function fetchAllData() {
  const res = await fetch(`/api/data?sitePin=${encodeURIComponent(getSitePin())}`);
  if (res.status === 401) throw new Error(UNAUTHORIZED);
  if (!res.ok) throw new Error("資料讀取失敗");
  return res.json(); // { kids, chores, pendingChores }
}

export async function fetchTransactions(kidId) {
  const res = await fetch(`/api/transactions?kidId=${kidId}&sitePin=${encodeURIComponent(getSitePin())}`);
  if (res.status === 401) throw new Error(UNAUTHORIZED);
  if (!res.ok) throw new Error("資料讀取失敗");
  const data = await res.json();
  return data.transactions;
}

// 只看一類的紀錄（group：income / expense / points），回傳 { transactions, hasMore }
export async function fetchHistory(kidId, group, limit) {
  const query = new URLSearchParams({ kidId, group, limit, sitePin: getSitePin() });
  const res = await fetch(`/api/transactions?${query}`);
  if (res.status === 401) throw new Error(UNAUTHORIZED);
  if (!res.ok) throw new Error("資料讀取失敗");
  return res.json();
}

// 測試候選密碼（登入畫面用，不是從 localStorage 讀，是使用者剛打的那組）
export async function verifySitePin(candidatePin) {
  const res = await fetch("/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "verify_site_pin", sitePin: candidatePin, payload: {} }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "驗證失敗");
  return data.ok;
}

export const changeSitePin = (newSitePin, parentPin) => post("change_site_pin", { newSitePin }, parentPin);
// 功能開關：feature 是 spinWheel（小轉盤）或 rewardWheel（獎勵轉盤）
export const setFeature = (feature, on) => post("set_feature", { feature, on });

export const requestChore = (kidId, chore) =>
  post("request_chore", { kidId, choreId: chore.id, choreName: chore.name, amount: chore.amount });

export const completeChoreDirect = (kidId, chore) =>
  post("complete_chore_direct", { kidId, choreName: chore.name, amount: chore.amount });

export const setGoal = (kidId, goal) =>
  post("set_goal", { kidId, goalName: goal?.name || null, goalAmount: goal?.amount || null });

export const verifyPin = (pin) => post("verify_pin", {}, pin).then((d) => d.ok);

export const approveChore = (pendingId, pin) => post("approve_chore", { pendingId }, pin);
export const rejectChore = (pendingId, pin) => post("reject_chore", { pendingId }, pin);
export const adjustBalance = (kidId, type, amount, note, pin) =>
  post("adjust_balance", { kidId, type, amount, note }, pin);
export const addKid = (name, avatar, themeId, pin) => post("add_kid", { name, avatar, themeId }, pin);
export const updateKid = (kidId, fields, pin) => post("update_kid", { kidId, ...fields }, pin);
export const reorderKids = (ids, pin) => post("reorder_kids", { ids }, pin);
export const addChore = (name, amount, pin) => post("add_chore", { name, amount }, pin);
export const deleteChore = (choreId, pin) => post("delete_chore", { choreId }, pin);
export const updateChore = (choreId, name, amount, pin) => post("update_chore", { choreId, name, amount }, pin);
export const changePin = (newPin, pin) => post("change_pin", { newPin }, pin);

// ------- 生活責任 -------
export const toggleResponsibility = (kidId, responsibilityId) =>
  post("toggle_responsibility", { kidId, responsibilityId });
export const addResponsibility = (kidId, name, points, pin) => post("add_responsibility", { kidId, name, points }, pin);
export const deleteResponsibility = (responsibilityId, pin) => post("delete_responsibility", { responsibilityId }, pin);
export const updateResponsibility = (responsibilityId, name, points, pin) =>
  post("update_responsibility", { responsibilityId, name, points }, pin);

// ------- 特殊任務 -------
export const requestMissionComplete = (missionId) => post("request_mission_complete", { missionId });
export const addMission = (kidId, name, amount, pin) => post("add_mission", { kidId, name, amount }, pin);
export const approveMission = (missionId, pin) => post("approve_mission", { missionId }, pin);
export const rejectMission = (missionId, pin) => post("reject_mission", { missionId }, pin);
export const deleteMission = (missionId, pin) => post("delete_mission", { missionId }, pin);
export const updateMission = (missionId, name, amount, pin) => post("update_mission", { missionId, name, amount }, pin);

// ------- 責任值 / 違規紀錄 -------
export const awardPoints = (kidId, delta, reason, pin) => post("award_points", { kidId, delta, reason }, pin);
export const addViolation = (kidId, description, moneyDelta, pointsDelta, privilegeNote, pin) =>
  post("add_violation", { kidId, description, moneyDelta, pointsDelta, privilegeNote }, pin);

// ------- 固定零用錢 / 固定支出 / 利息 -------
export const addAllowanceRule = (kidId, amount, frequency, dayOfWeek, dayOfMonth, pin) =>
  post("add_allowance_rule", { kidId, amount, frequency, dayOfWeek, dayOfMonth }, pin);
export const deleteAllowanceRule = (ruleId, pin) => post("delete_allowance_rule", { ruleId }, pin);
export const updateAllowanceRule = (ruleId, amount, frequency, dayOfWeek, dayOfMonth, pin) =>
  post("update_allowance_rule", { ruleId, amount, frequency, dayOfWeek, dayOfMonth }, pin);
export const addExpenseRule = (kidId, name, amount, dayOfMonth, pin) =>
  post("add_expense_rule", { kidId, name, amount, dayOfMonth }, pin);
export const deleteExpenseRule = (ruleId, pin) => post("delete_expense_rule", { ruleId }, pin);
export const updateExpenseRule = (ruleId, name, amount, dayOfMonth, pin) =>
  post("update_expense_rule", { ruleId, name, amount, dayOfMonth }, pin);
export const setInterestRate = (kidId, rate, pin) => post("set_interest_rate", { kidId, rate }, pin);

// ------- 責任值兌換清單 -------
export const redeemReward = (kidId, rewardItemId) => post("redeem_reward", { kidId, rewardItemId });
export const addRewardItem = (name, pointsCost, pin) => post("add_reward_item", { name, pointsCost }, pin);
export const deleteRewardItem = (rewardItemId, pin) => post("delete_reward_item", { rewardItemId }, pin);
export const updateRewardItem = (rewardItemId, name, pointsCost, pin) =>
  post("update_reward_item", { rewardItemId, name, pointsCost }, pin);

// ------- 挑戰 -------
export const addChallenge = (kidId, name, targetCount, rewardMoney, rewardPoints) =>
  post("add_challenge", { kidId, name, targetCount, rewardMoney, rewardPoints });
export const updateChallenge = (challengeId, name, targetCount, rewardMoney, rewardPoints) =>
  post("update_challenge", { challengeId, name, targetCount, rewardMoney, rewardPoints });
export const deleteChallenge = (challengeId) => post("delete_challenge", { challengeId });
export const tickChallenge = (challengeId) => post("tick_challenge", { challengeId });
export const untickChallenge = (challengeId) => post("untick_challenge", { challengeId });

// ------- 手機推播訂閱 -------
export const savePushSubscription = (sub, label) =>
  post("save_push_subscription", {
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    label,
  });
export const deletePushSubscription = (endpoint) => post("delete_push_subscription", { endpoint });

// ------- 小轉盤 -------
export const addWheelOption = (presetId, label, sortOrder, emoji = "") =>
  post("add_wheel_option", { presetId, label, sortOrder, emoji });
export const addWheelPreset = (name) => post("add_wheel_preset", { name });
export const renameWheelPreset = (presetId, name) => post("rename_wheel_preset", { presetId, name });
export const deleteWheelPreset = (presetId) => post("delete_wheel_preset", { presetId });
export const updateWheelOption = (optionId, label, emoji = "") => post("update_wheel_option", { optionId, label, emoji });
export const deleteWheelOption = (optionId) => post("delete_wheel_option", { optionId });
export const reorderWheelOptions = (ids) => post("reorder_wheel_options", { ids });

// ------- 每日獎勵轉盤 -------
// 小寵物：今天的責任做完，收下寵物送的禮物（一天一次）
export const claimPetGift = (kidId) => post("claim_pet_gift", { kidId });
export const renamePet = (kidId, name) => post("rename_pet", { kidId, name });
export const choosePet = (kidId, species) => post("choose_pet", { kidId, species });
export const hatchPet = (kidId) => post("hatch_pet", { kidId });
// 換寵物（回到選蛋）要家長密碼
export const resetPet = (kidId, parentPin) => post("reset_pet", { kidId }, parentPin);

export const spinRewardWheel = (kidId) => post("spin_reward_wheel", { kidId });
// 家長加碼：要家長密碼，不用完成今日責任、也不佔掉當天那一次
export const spinRewardWheelBonus = (kidId, parentPin) => post("spin_reward_wheel_bonus", { kidId }, parentPin);
export const addRewardWheelOption = (label, rewardPoints, rewardMoney, weight, sortOrder, emoji = "") =>
  post("add_reward_wheel_option", { label, rewardPoints, rewardMoney, weight, sortOrder, emoji });
export const updateRewardWheelOption = (optionId, label, rewardPoints, rewardMoney, weight, emoji = "") =>
  post("update_reward_wheel_option", { optionId, label, rewardPoints, rewardMoney, weight, emoji });
export const deleteRewardWheelOption = (optionId) => post("delete_reward_wheel_option", { optionId });
export const reorderRewardWheelOptions = (ids) => post("reorder_reward_wheel_options", { ids });

// ------- 七天寶箱 -------
export const openChest = (kidId) => post("open_chest", { kidId });
export const addChestPrize = (label, rewardPoints, rewardMoney, weight, sortOrder, emoji = "") =>
  post("add_chest_prize", { label, rewardPoints, rewardMoney, weight, sortOrder, emoji });
export const updateChestPrize = (optionId, label, rewardPoints, rewardMoney, weight, emoji = "") =>
  post("update_chest_prize", { optionId, label, rewardPoints, rewardMoney, weight, emoji });
export const deleteChestPrize = (optionId) => post("delete_chest_prize", { optionId });
export const reorderChestPrizes = (ids) => post("reorder_chest_prizes", { ids });

// ------- 閱讀換快樂時數 -------
export const logReading = (kidId, minutes, note) => post("log_reading", { kidId, minutes, note });
export const useHappyTime = (kidId, kind, minutes) => post("use_happy_time", { kidId, kind, minutes });
// 刪紀錄、改換算比例要家長密碼
export const deleteHappyLog = (logId, parentPin) => post("delete_happy_log", { logId }, parentPin);
export const setHappyRate = (read, play, parentPin) => post("set_happy_rate", { read, play }, parentPin);

// ------- 兌換券 -------
export const useCoupon = (couponId) => post("use_coupon", { couponId });
export const deleteCoupon = (couponId) => post("delete_coupon", { couponId });
