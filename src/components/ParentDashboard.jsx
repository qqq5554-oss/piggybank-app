import React, { useState, useEffect } from "react";
import { ChevronLeft, Check, X, Plus, Pencil, ChevronUp, ChevronDown } from "lucide-react";
import {
  fetchTransactions,
  approveChore,
  rejectChore,
  adjustBalance,
  addKid,
  updateKid,
  reorderKids,
  addChore,
  deleteChore,
  addResponsibility,
  deleteResponsibility,
  addMission,
  approveMission,
  rejectMission,
  deleteMission,
  awardPoints,
  addViolation,
  addAllowanceRule,
  deleteAllowanceRule,
  addExpenseRule,
  deleteExpenseRule,
  setInterestRate,
  updateChore,
  updateResponsibility,
  updateMission,
  updateAllowanceRule,
  updateExpenseRule,
  changeSitePin,
  changePin,
  setFeature,
  setSitePin,
  addRewardItem,
  deleteRewardItem,
  updateRewardItem,
} from "../api/client";
import { isValidMinutes } from "../../lib/happyTime.js";
import { currency, formatDate, themeOf, KID_THEMES, AVATARS } from "../utils/format";
import { subscribePush, unsubscribePush, getExistingSubscription, pushSupported, isIOS, isStandalone } from "../utils/push";
import WheelOptionsEditor from "./WheelOptionsEditor";
import { addRewardWheelOption, updateRewardWheelOption, deleteRewardWheelOption, reorderRewardWheelOptions } from "../api/client";
import { addChestPrize, updateChestPrize, deleteChestPrize, reorderChestPrizes } from "../api/client";
import { setHappyRate } from "../api/client";
import PinPadModal from "./PinPadModal";
import TransactionList from "./TransactionList";

const WEEKDAY_LABELS = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];

export default function ParentDashboard({
  kids,
  chores,
  pendingChores,
  responsibilities,
  missions,
  allowanceRules,
  expenseRules,
  rewardItems,
  rewardWheelOptions = [],
  chestPrizes = [],
  features = { spinWheel: true, rewardWheel: true },
  happyRate,
  vapidPublicKey,
  pin,
  onBack,
  refetch,
}) {
  const [tab, setTab] = useState("review");
  const pendingMissionCount = missions.filter((m) => m.status === "pending").length;
  const reviewCount = pendingChores.length + pendingMissionCount;

  return (
    <div style={{ minHeight: "100vh" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 14px 10px" }}>
        <button onClick={onBack} style={{ background: "#F1E7DC", border: "none", borderRadius: 10, width: 34, height: 34 }}>
          <ChevronLeft size={22} color="#5A4632" />
        </button>
        <span style={{ fontFamily: "'Baloo 2', sans-serif", fontWeight: 800 }}>管理</span>
        <div style={{ width: 34 }} />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "0 14px 10px" }}>
        {[
          { id: "review", label: `審核${reviewCount ? ` (${reviewCount})` : ""}` },
          { id: "kids", label: "管理帳戶" },
          { id: "chores", label: "家事清單" },
          { id: "responsibilities", label: "生活責任" },
          { id: "missions", label: "特殊任務" },
          { id: "rewards", label: "兌換清單" },
          { id: "rewardWheel", label: "獎勵轉盤" },
          { id: "chest", label: "七天寶箱" },
          { id: "happy", label: "快樂時數" },
          { id: "recurring", label: "定期收支" },
          { id: "settings", label: "設定" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: "8px 12px",
              borderRadius: 20,
              border: "none",
              whiteSpace: "nowrap",
              fontWeight: 700,
              fontSize: 12.5,
              background: tab === t.id ? "#5A4632" : "#F1E7DC",
              color: tab === t.id ? "#fff" : "#8A7457",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding: "6px 14px 40px" }}>
        {tab === "review" && <ReviewTab kids={kids} pendingChores={pendingChores} missions={missions} pin={pin} refetch={refetch} />}
        {tab === "kids" && <KidsManageTab kids={kids} pin={pin} refetch={refetch} />}
        {tab === "chores" && <ChoresManageTab chores={chores} pin={pin} refetch={refetch} />}
        {tab === "responsibilities" && <ResponsibilitiesManageTab kids={kids} responsibilities={responsibilities} pin={pin} refetch={refetch} />}
        {tab === "missions" && <MissionsManageTab kids={kids} missions={missions} pin={pin} refetch={refetch} />}
        {tab === "rewards" && <RewardsManageTab rewardItems={rewardItems} pin={pin} refetch={refetch} />}
        {tab === "rewardWheel" && <RewardWheelManageTab options={rewardWheelOptions} refetch={refetch} />}
        {tab === "chest" && <ChestManageTab prizes={chestPrizes} refetch={refetch} />}
        {tab === "happy" && <HappyRateTab rate={happyRate} refetch={refetch} />}
        {tab === "recurring" && (
          <RecurringManageTab kids={kids} allowanceRules={allowanceRules} expenseRules={expenseRules} pin={pin} refetch={refetch} />
        )}
        {tab === "settings" && <SettingsTab pin={pin} vapidPublicKey={vapidPublicKey} features={features} refetch={refetch} />}
      </div>
    </div>
  );
}

// ---------------- 審核 ----------------
function ReviewTab({ kids, pendingChores, missions, pin, refetch }) {
  const kidMap = Object.fromEntries(kids.map((k) => [k.id, k]));
  const [processingId, setProcessingId] = useState(null);
  const pendingMissions = missions.filter((m) => m.status === "pending");

  const approve = async (p) => {
    setProcessingId(p.id);
    try {
      await approveChore(p.id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setProcessingId(null);
    }
  };
  const reject = async (p) => {
    setProcessingId(p.id);
    try {
      await rejectChore(p.id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setProcessingId(null);
    }
  };

  const approveMissionItem = async (m) => {
    setProcessingId(m.id);
    try {
      await approveMission(m.id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setProcessingId(null);
    }
  };
  const rejectMissionItem = async (m) => {
    setProcessingId(m.id);
    try {
      await rejectMission(m.id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setProcessingId(null);
    }
  };

  if (pendingChores.length === 0 && pendingMissions.length === 0) {
    return <div style={{ textAlign: "center", color: "#B4A392", padding: 30 }}>目前沒有待審核的申請 ✅</div>;
  }

  return (
    <div>
      {pendingChores.map((p) => {
        const kid = kidMap[p.kid_id];
        return (
          <div key={p.id} style={{ background: "#fff", borderRadius: 14, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 24 }}>{kid?.avatar}</span>
              <div>
                <div style={{ fontWeight: 800 }}>{kid?.name} · {p.chore_name}</div>
                <div style={{ fontSize: 11, color: "#B4A392" }}>{formatDate(p.created_at)}</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontWeight: 800, color: "#3DB88A" }}>+{p.amount}</span>
              <button
                onClick={() => reject(p)}
                disabled={processingId === p.id}
                style={{ width: 30, height: 30, borderRadius: "50%", border: "1.5px solid #F1D4D4", background: "#FFF5F5", opacity: processingId === p.id ? 0.5 : 1 }}
              >
                <X size={16} color="#E85D5D" />
              </button>
              <button
                onClick={() => approve(p)}
                disabled={processingId === p.id}
                style={{ width: 30, height: 30, borderRadius: "50%", border: "none", background: "#3DB88A", opacity: processingId === p.id ? 0.5 : 1 }}
              >
                <Check size={16} color="#fff" />
              </button>
            </div>
          </div>
        );
      })}

      {pendingMissions.map((m) => {
        const kid = kidMap[m.kid_id];
        return (
          <div key={m.id} style={{ background: "#fff", borderRadius: 14, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 24 }}>{kid?.avatar}</span>
              <div>
                <div style={{ fontWeight: 800 }}>{kid?.name} · 🎯 {m.name}</div>
                <div style={{ fontSize: 11, color: "#B4A392" }}>特殊任務</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontWeight: 800, color: "#3DB88A" }}>+{m.amount}</span>
              <button
                onClick={() => rejectMissionItem(m)}
                disabled={processingId === m.id}
                style={{ width: 30, height: 30, borderRadius: "50%", border: "1.5px solid #F1D4D4", background: "#FFF5F5", opacity: processingId === m.id ? 0.5 : 1 }}
              >
                <X size={16} color="#E85D5D" />
              </button>
              <button
                onClick={() => approveMissionItem(m)}
                disabled={processingId === m.id}
                style={{ width: 30, height: 30, borderRadius: "50%", border: "none", background: "#3DB88A", opacity: processingId === m.id ? 0.5 : 1 }}
              >
                <Check size={16} color="#fff" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------- 管理帳戶 ----------------
function KidsManageTab({ kids, pin, refetch }) {
  const [openId, setOpenId] = useState(kids[0]?.id || null);
  const [addingKid, setAddingKid] = useState(false);
  const [moving, setMoving] = useState(false);

  // 首頁卡片的上下順序照這裡排；加錢扣錢都不會影響
  const move = async (index, dir) => {
    const to = index + dir;
    if (to < 0 || to >= kids.length || moving) return;
    const next = kids.map((k) => k.id);
    [next[index], next[to]] = [next[to], next[index]];
    setMoving(true);
    try {
      await reorderKids(next, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setMoving(false);
    }
  };

  const handleAddKid = async () => {
    const usedThemes = kids.map((k) => k.theme_id);
    const theme = KID_THEMES.find((t) => !usedThemes.includes(t.id)) || KID_THEMES[kids.length % KID_THEMES.length];
    setAddingKid(true);
    try {
      await addKid("新朋友", AVATARS[kids.length % AVATARS.length], theme.id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setAddingKid(false);
    }
  };

  return (
    <div>
      {kids.length > 1 && (
        <div style={{ fontSize: 11.5, color: "#C4B4A0", marginBottom: 8, lineHeight: 1.7 }}>
          用右邊的箭頭調整首頁卡片的上下順序，排好之後就固定不動。
        </div>
      )}
      {kids.map((kid, i) => (
        <div key={kid.id} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <KidManageCard kid={kid} isOpen={openId === kid.id} onToggle={() => setOpenId(openId === kid.id ? null : kid.id)} pin={pin} refetch={refetch} />
          </div>
          {kids.length > 1 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingTop: 14 }}>
              <MoveButton dir="up" disabled={i === 0 || moving} onClick={() => move(i, -1)} />
              <MoveButton dir="down" disabled={i === kids.length - 1 || moving} onClick={() => move(i, 1)} />
            </div>
          )}
        </div>
      ))}
      <button
        onClick={handleAddKid}
        disabled={addingKid}
        style={{ width: "100%", padding: 12, borderRadius: 14, border: "2px dashed #D8C6B0", background: "none", fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, opacity: addingKid ? 0.6 : 1 }}
      >
        <Plus size={18} /> {addingKid ? "新增中..." : "新增小朋友"}
      </button>
    </div>
  );
}

function MoveButton({ dir, disabled, onClick }) {
  const Icon = dir === "up" ? ChevronUp : ChevronDown;
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={dir === "up" ? "往上移" : "往下移"}
      style={{
        width: 30,
        height: 28,
        borderRadius: 9,
        border: "none",
        background: "#F1E7DC",
        opacity: disabled ? 0.35 : 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon size={16} color="#8A7457" />
    </button>
  );
}

function KidManageCard({ kid, isOpen, onToggle, pin, refetch }) {
  const theme = themeOf(kid.theme_id);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [type, setType] = useState("income");
  const [transactions, setTransactions] = useState([]);
  const [savingField, setSavingField] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [pointsDelta, setPointsDelta] = useState("");
  const [pointsReason, setPointsReason] = useState("");
  const [awardingPoints, setAwardingPoints] = useState(false);
  const [violationDesc, setViolationDesc] = useState("");
  const [violationMoney, setViolationMoney] = useState("");
  const [violationPoints, setViolationPoints] = useState("");
  const [violationPrivilege, setViolationPrivilege] = useState("");
  const [savingViolation, setSavingViolation] = useState(false);

  useEffect(() => {
    if (isOpen) fetchTransactions(kid.id).then((t) => setTransactions(t.slice(0, 5))).catch(console.error);
  }, [isOpen, kid.id]);

  const updateField = async (fields) => {
    setSavingField(true);
    try {
      await updateKid(kid.id, fields, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingField(false);
    }
  };

  const adjust = async () => {
    const amt = Number(amount);
    if (!amt || amt <= 0) return;
    const defaultNote = type === "income" ? "家長加值" : type === "penalty" ? "違規扣款" : "日常花費";
    setAdjusting(true);
    try {
      await adjustBalance(kid.id, type, amt, note.trim() || defaultNote, pin);
      setAmount("");
      setNote("");
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setAdjusting(false);
    }
  };

  const rename = async (newName) => {
    if (newName.trim() && newName.trim() !== kid.name) {
      await updateField({ name: newName.trim() });
    }
  };

  const doAwardPoints = async () => {
    const d = Number(pointsDelta);
    if (!d) return;
    setAwardingPoints(true);
    try {
      await awardPoints(kid.id, d, pointsReason.trim() || (d > 0 ? "表現良好" : "扣分"), pin);
      setPointsDelta("");
      setPointsReason("");
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setAwardingPoints(false);
    }
  };

  const submitViolation = async () => {
    if (!violationDesc.trim()) return;
    const moneyDelta = violationMoney ? -Math.abs(Number(violationMoney)) : 0;
    const pointsDeltaVal = violationPoints ? -Math.abs(Number(violationPoints)) : 0;
    setSavingViolation(true);
    try {
      await addViolation(kid.id, violationDesc.trim(), moneyDelta, pointsDeltaVal, violationPrivilege.trim() || null, pin);
      setViolationDesc("");
      setViolationMoney("");
      setViolationPoints("");
      setViolationPrivilege("");
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingViolation(false);
    }
  };

  return (
    <div style={{ border: `2px solid ${isOpen ? theme.accent : "#EEE4D8"}`, borderRadius: 16, marginBottom: 10, background: "#fff", overflow: "hidden" }}>
      <button onClick={onToggle} style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", background: "none", border: "none" }}>
        <span style={{ fontSize: 22 }}>{kid.avatar}</span>
        <div style={{ flex: 1, textAlign: "left" }}>
          <div style={{ fontWeight: 800 }}>{kid.name}</div>
          <div style={{ fontSize: 12, color: "#B4A392" }}>{currency(kid.balance)} · ⭐ {kid.character_points || 0}</div>
        </div>
      </button>

      {isOpen && (
        <div style={{ padding: "0 14px 16px" }}>
          <label style={labelStyle}>名字</label>
          <input style={inputStyle} defaultValue={kid.name} onBlur={(e) => rename(e.target.value)} />

          <label style={labelStyle}>頭像</label>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {AVATARS.map((a) => (
              <button
                key={a}
                disabled={savingField}
                onClick={() => updateField({ avatar: a })}
                style={{ width: 36, height: 36, borderRadius: 10, border: `2px solid ${kid.avatar === a ? theme.accent : "transparent"}`, background: kid.avatar === a ? theme.bg : "#F7F1E9", fontSize: 18, opacity: savingField ? 0.5 : 1 }}
              >
                {a}
              </button>
            ))}
          </div>

          <label style={labelStyle}>顏色主題</label>
          <div style={{ display: "flex", gap: 6 }}>
            {KID_THEMES.map((t) => (
              <button
                key={t.id}
                disabled={savingField}
                onClick={() => updateField({ themeId: t.id })}
                style={{ width: 32, height: 32, borderRadius: "50%", background: t.accent, border: `3px solid ${kid.theme_id === t.id ? "#5A4632" : "transparent"}`, opacity: savingField ? 0.5 : 1 }}
              />
            ))}
          </div>

          <div style={{ height: 1, background: "#F1E7DC", margin: "16px 0" }} />

          <label style={labelStyle}>加減錢</label>
          <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
            {[
              { id: "income", label: "加錢" },
              { id: "expense", label: "日常花費" },
              { id: "penalty", label: "懲罰扣款" },
            ].map((opt) => (
              <button
                key={opt.id}
                onClick={() => setType(opt.id)}
                style={{
                  flex: 1,
                  padding: "8px 6px",
                  borderRadius: 10,
                  border: `2px solid ${type === opt.id ? theme.accent : "#F1E7DC"}`,
                  background: type === opt.id ? theme.bg : "#fff",
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input style={{ ...inputStyle, width: 90 }} type="number" placeholder="金額" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <input style={{ ...inputStyle, flex: 1 }} placeholder="備註（選填）" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <button onClick={adjust} disabled={adjusting} style={{ ...primaryBtnStyle, background: theme.accent, marginTop: 10, opacity: adjusting ? 0.6 : 1 }}>
            {adjusting ? "送出中..." : "確認送出"}
          </button>

          <div style={{ height: 1, background: "#F1E7DC", margin: "16px 0" }} />

          <label style={labelStyle}>⭐ 責任值增減（主動幫忙、禮貌、分享...）</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input style={{ ...inputStyle, width: 70 }} type="number" placeholder="+/-" value={pointsDelta} onChange={(e) => setPointsDelta(e.target.value)} />
            <input style={{ ...inputStyle, flex: 1 }} placeholder="原因（選填）" value={pointsReason} onChange={(e) => setPointsReason(e.target.value)} />
          </div>
          <button onClick={doAwardPoints} disabled={awardingPoints} style={{ ...primaryBtnStyle, background: "#94795F", marginTop: 10, opacity: awardingPoints ? 0.6 : 1 }}>
            {awardingPoints ? "送出中..." : "送出"}
          </button>

          <div style={{ height: 1, background: "#F1E7DC", margin: "16px 0" }} />

          <label style={labelStyle}>❌ 違規紀錄</label>
          <input style={{ ...inputStyle, marginBottom: 8 }} placeholder="發生什麼事？" value={violationDesc} onChange={(e) => setViolationDesc(e.target.value)} />
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input style={{ ...inputStyle, flex: 1 }} type="number" placeholder="扣多少錢（選填）" value={violationMoney} onChange={(e) => setViolationMoney(e.target.value)} />
            <input style={{ ...inputStyle, flex: 1 }} type="number" placeholder="扣多少責任值（選填）" value={violationPoints} onChange={(e) => setViolationPoints(e.target.value)} />
          </div>
          <input style={{ ...inputStyle, marginBottom: 8 }} placeholder="禁止的權利（選填，例如：今天不能玩 Switch）" value={violationPrivilege} onChange={(e) => setViolationPrivilege(e.target.value)} />
          <button onClick={submitViolation} disabled={savingViolation} style={{ ...primaryBtnStyle, background: "#E85D5D", opacity: savingViolation ? 0.6 : 1 }}>
            {savingViolation ? "送出中..." : "登記違規"}
          </button>

          {transactions.length > 0 && (
            <>
              <div style={{ height: 1, background: "#F1E7DC", margin: "16px 0" }} />
              <label style={labelStyle}>最近紀錄</label>
              <TransactionList transactions={transactions} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------- 家事清單管理 ----------------
function ChoresManageTab({ chores, pin, refetch }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const add = async () => {
    if (!name.trim() || !Number(amount) || Number(amount) <= 0) return;
    setAdding(true);
    try {
      await addChore(name.trim(), Number(amount), pin);
      setName("");
      setAmount("");
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setAdding(false);
    }
  };

  const remove = async (id) => {
    setRemovingId(id);
    try {
      await deleteChore(id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setRemovingId(null);
    }
  };

  const startEdit = (c) => {
    setEditingId(c.id);
    setEditName(c.name);
    setEditAmount(String(c.amount));
  };

  const saveEdit = async () => {
    if (!editName.trim() || !Number(editAmount) || Number(editAmount) <= 0) return;
    setSavingEdit(true);
    try {
      await updateChore(editingId, editName.trim(), Number(editAmount), pin);
      setEditingId(null);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
        {chores.map((c) =>
          editingId === c.id ? (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12 }}>
              <input style={{ ...inputStyle, flex: 1 }} value={editName} onChange={(e) => setEditName(e.target.value)} />
              <input style={{ ...inputStyle, width: 70 }} type="number" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} />
              <button
                onClick={saveEdit}
                disabled={savingEdit}
                style={{ width: 26, height: 26, borderRadius: "50%", border: "none", background: "#3DB88A", opacity: savingEdit ? 0.5 : 1 }}
              >
                <Check size={14} color="#fff" />
              </button>
              <button onClick={() => setEditingId(null)} disabled={savingEdit} style={{ width: 26, height: 26, borderRadius: "50%", border: "none", background: "#F7F1E9" }}>
                <X size={14} color="#B4A392" />
              </button>
            </div>
          ) : (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12, fontWeight: 700 }}>
              <span style={{ flex: 1 }}>{c.name}</span>
              <span style={{ color: "#3DB88A", fontWeight: 800 }}>+{c.amount}</span>
              <button onClick={() => startEdit(c)} style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F1E7DC" }}>
                <Pencil size={12} color="#8A7457" />
              </button>
              <button
                onClick={() => remove(c.id)}
                disabled={removingId === c.id}
                style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F7F1E9", opacity: removingId === c.id ? 0.5 : 1 }}
              >
                <X size={14} color="#B4A392" />
              </button>
            </div>
          )
        )}
      </div>
      <label style={labelStyle}>新增家事項目</label>
      <div style={{ display: "flex", gap: 8 }}>
        <input style={{ ...inputStyle, flex: 1 }} placeholder="家事名稱" value={name} onChange={(e) => setName(e.target.value)} />
        <input style={{ ...inputStyle, width: 90 }} type="number" placeholder="金額" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <button onClick={add} disabled={adding} style={{ ...primaryBtnStyle, background: "#E86A3A", marginTop: 10, opacity: adding ? 0.6 : 1 }}>
        {adding ? "新增中..." : "新增"}
      </button>
    </div>
  );
}

// ---------------- 生活責任管理 ----------------
function ResponsibilitiesManageTab({ kids, responsibilities, pin, refetch }) {
  const [kidId, setKidId] = useState(kids[0]?.id || "");
  const [name, setName] = useState("");
  const [points, setPoints] = useState("1");
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editPoints, setEditPoints] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const kidResponsibilities = responsibilities.filter((r) => r.kid_id === kidId);

  const add = async () => {
    if (!kidId || !name.trim() || !Number(points) || Number(points) <= 0) return;
    setAdding(true);
    try {
      await addResponsibility(kidId, name.trim(), Number(points), pin);
      setName("");
      setPoints("1");
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setAdding(false);
    }
  };

  const remove = async (id) => {
    setRemovingId(id);
    try {
      await deleteResponsibility(id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setRemovingId(null);
    }
  };

  const startEdit = (r) => {
    setEditingId(r.id);
    setEditName(r.name);
    setEditPoints(String(r.points));
  };

  const saveEdit = async () => {
    if (!editName.trim() || !Number(editPoints) || Number(editPoints) <= 0) return;
    setSavingEdit(true);
    try {
      await updateResponsibility(editingId, editName.trim(), Number(editPoints), pin);
      setEditingId(null);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div>
      <label style={labelStyle}>指定小孩</label>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {kids.map((k) => (
          <button
            key={k.id}
            onClick={() => setKidId(k.id)}
            style={{
              flex: 1,
              padding: "8px 6px",
              borderRadius: 10,
              border: "none",
              fontWeight: 700,
              fontSize: 13,
              background: kidId === k.id ? "#5A4632" : "#F1E7DC",
              color: kidId === k.id ? "#fff" : "#8A7457",
            }}
          >
            {k.avatar} {k.name}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
        {kidResponsibilities.length === 0 && (
          <div style={{ textAlign: "center", color: "#B4A392", padding: "16px 0", fontSize: 13 }}>
            這個小孩還沒有生活責任項目
          </div>
        )}
        {kidResponsibilities.map((r) =>
          editingId === r.id ? (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12 }}>
              <input style={{ ...inputStyle, flex: 1 }} value={editName} onChange={(e) => setEditName(e.target.value)} />
              <input style={{ ...inputStyle, width: 60 }} type="number" value={editPoints} onChange={(e) => setEditPoints(e.target.value)} />
              <button
                onClick={saveEdit}
                disabled={savingEdit}
                style={{ width: 26, height: 26, borderRadius: "50%", border: "none", background: "#3DB88A", opacity: savingEdit ? 0.5 : 1 }}
              >
                <Check size={14} color="#fff" />
              </button>
              <button onClick={() => setEditingId(null)} disabled={savingEdit} style={{ width: 26, height: 26, borderRadius: "50%", border: "none", background: "#F7F1E9" }}>
                <X size={14} color="#B4A392" />
              </button>
            </div>
          ) : (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12, fontWeight: 700 }}>
              <span style={{ flex: 1 }}>{r.name}</span>
              <span style={{ color: "#94795F", fontWeight: 800 }}>+{r.points}⭐</span>
              <button onClick={() => startEdit(r)} style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F1E7DC" }}>
                <Pencil size={12} color="#8A7457" />
              </button>
              <button
                onClick={() => remove(r.id)}
                disabled={removingId === r.id}
                style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F7F1E9", opacity: removingId === r.id ? 0.5 : 1 }}
              >
                <X size={14} color="#B4A392" />
              </button>
            </div>
          )
        )}
      </div>
      <label style={labelStyle}>新增生活責任項目</label>
      <div style={{ display: "flex", gap: 8 }}>
        <input style={{ ...inputStyle, flex: 1 }} placeholder="項目名稱" value={name} onChange={(e) => setName(e.target.value)} />
        <input style={{ ...inputStyle, width: 70 }} type="number" placeholder="⭐" value={points} onChange={(e) => setPoints(e.target.value)} />
      </div>
      <button onClick={add} disabled={adding} style={{ ...primaryBtnStyle, background: "#94795F", marginTop: 10, opacity: adding ? 0.6 : 1 }}>
        {adding ? "新增中..." : "新增"}
      </button>
    </div>
  );
}

// ---------------- 責任值兌換清單管理 ----------------
function RewardsManageTab({ rewardItems, pin, refetch }) {
  const [name, setName] = useState("");
  const [pointsCost, setPointsCost] = useState("");
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editPointsCost, setEditPointsCost] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const add = async () => {
    if (!name.trim() || !Number(pointsCost) || Number(pointsCost) <= 0) return;
    setAdding(true);
    try {
      await addRewardItem(name.trim(), Number(pointsCost), pin);
      setName("");
      setPointsCost("");
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setAdding(false);
    }
  };

  const remove = async (id) => {
    setRemovingId(id);
    try {
      await deleteRewardItem(id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setRemovingId(null);
    }
  };

  const startEdit = (r) => {
    setEditingId(r.id);
    setEditName(r.name);
    setEditPointsCost(String(r.points_cost));
  };

  const saveEdit = async () => {
    if (!editName.trim() || !Number(editPointsCost) || Number(editPointsCost) <= 0) return;
    setSavingEdit(true);
    try {
      await updateRewardItem(editingId, editName.trim(), Number(editPointsCost), pin);
      setEditingId(null);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div>
      <div style={{ fontSize: 12, color: "#B4A392", marginBottom: 10 }}>
        小孩點擊帳戶頁面的「⭐ 責任值」就會看到這份清單，可以直接用責任值兌換。
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
        {rewardItems.map((r) =>
          editingId === r.id ? (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12 }}>
              <input style={{ ...inputStyle, flex: 1 }} value={editName} onChange={(e) => setEditName(e.target.value)} />
              <input style={{ ...inputStyle, width: 60 }} type="number" value={editPointsCost} onChange={(e) => setEditPointsCost(e.target.value)} />
              <button
                onClick={saveEdit}
                disabled={savingEdit}
                style={{ width: 26, height: 26, borderRadius: "50%", border: "none", background: "#3DB88A", opacity: savingEdit ? 0.5 : 1 }}
              >
                <Check size={14} color="#fff" />
              </button>
              <button onClick={() => setEditingId(null)} disabled={savingEdit} style={{ width: 26, height: 26, borderRadius: "50%", border: "none", background: "#F7F1E9" }}>
                <X size={14} color="#B4A392" />
              </button>
            </div>
          ) : (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12, fontWeight: 700 }}>
              <span style={{ flex: 1 }}>{r.name}</span>
              <span style={{ color: "#94795F", fontWeight: 800 }}>{r.points_cost}⭐</span>
              <button onClick={() => startEdit(r)} style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F1E7DC" }}>
                <Pencil size={12} color="#8A7457" />
              </button>
              <button
                onClick={() => remove(r.id)}
                disabled={removingId === r.id}
                style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F7F1E9", opacity: removingId === r.id ? 0.5 : 1 }}
              >
                <X size={14} color="#B4A392" />
              </button>
            </div>
          )
        )}
      </div>
      <label style={labelStyle}>新增兌換項目</label>
      <div style={{ display: "flex", gap: 8 }}>
        <input style={{ ...inputStyle, flex: 1 }} placeholder="項目名稱（例如：決定晚餐吃什麼）" value={name} onChange={(e) => setName(e.target.value)} />
        <input style={{ ...inputStyle, width: 70 }} type="number" placeholder="⭐" value={pointsCost} onChange={(e) => setPointsCost(e.target.value)} />
      </div>
      <button onClick={add} disabled={adding} style={{ ...primaryBtnStyle, background: "#94795F", marginTop: 10, opacity: adding ? 0.6 : 1 }}>
        {adding ? "新增中..." : "新增"}
      </button>
    </div>
  );
}

// ---------------- 每日獎勵轉盤管理 ----------------
function RewardWheelManageTab({ options, refetch }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: "#B4A392", marginBottom: 12, lineHeight: 1.8 }}>
        小孩把「今日責任」全部打完卡之後，可以轉一次這個轉盤，一天一次。
        建議每一格都放好事（不要有「銘謝惠顧」），⭐ 和錢留空的話就是純獎勵，
        例如「多玩 10 分鐘」。「份數」決定中獎機率——想做稀有的神秘獎品，
        就把份數填得比別人小，轉盤上那一格也會畫得比較窄。
      </div>
      <WheelOptionsEditor
        options={options}
        withRewards
        withWeights
        onAdd={async ({ label, rewardPoints, rewardMoney, weight, emoji }) => {
          await addRewardWheelOption(label, rewardPoints, rewardMoney, weight, options.length + 1, emoji);
          await refetch();
        }}
        onUpdate={async (id, { label, rewardPoints, rewardMoney, weight, emoji }) => {
          await updateRewardWheelOption(id, label, rewardPoints, rewardMoney, weight, emoji);
          await refetch();
        }}
        onDelete={async (id) => {
          await deleteRewardWheelOption(id);
          await refetch();
        }}
        onReorder={async (ids) => {
          await reorderRewardWheelOptions(ids);
          await refetch();
        }}
      />
    </div>
  );
}

// ---------------- 七天寶箱管理 ----------------
function ChestManageTab({ prizes, refetch }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: "#B4A392", marginBottom: 12, lineHeight: 1.8 }}>
        小孩連續 7 天把今日責任全部做完，就可以開一個寶箱（第 14、21 天也各一個，中斷就重新算）。
        寶箱是比每天的小獎勵更大、更稀有的獎品，例如「週末選全家出去玩的地方」。
        ⭐ 和錢留空的話會變成一張兌換券；「份數」越小越難抽到。
        還沒設定獎品的話，寶箱會先送 10 顆星星。
      </div>
      <WheelOptionsEditor
        options={prizes}
        withRewards
        withWeights
        noWheel
        onAdd={async ({ label, rewardPoints, rewardMoney, weight, emoji }) => {
          await addChestPrize(label, rewardPoints, rewardMoney, weight, prizes.length + 1, emoji);
          await refetch();
        }}
        onUpdate={async (id, { label, rewardPoints, rewardMoney, weight, emoji }) => {
          await updateChestPrize(id, label, rewardPoints, rewardMoney, weight, emoji);
          await refetch();
        }}
        onDelete={async (id) => {
          await deleteChestPrize(id);
          await refetch();
        }}
        onReorder={async (ids) => {
          await reorderChestPrizes(ids);
          await refetch();
        }}
      />
    </div>
  );
}

// ---------------- 閱讀換快樂時數 ----------------
function HappyRateTab({ rate, refetch }) {
  const [read, setRead] = useState(String(rate.read));
  const [play, setPlay] = useState(String(rate.play));
  const [askPin, setAskPin] = useState(false);
  const [msg, setMsg] = useState("");
  const ok = isValidMinutes(Number(read)) && isValidMinutes(Number(play));

  const save = async (parentPin) => {
    await setHappyRate(Number(read), Number(play), parentPin);
    await refetch();
    setAskPin(false);
    setMsg("已更新 ✅");
  };

  return (
    <div>
      <div style={{ fontSize: 12, color: "#B4A392", marginBottom: 14, lineHeight: 1.8 }}>
        小孩記錄閱讀時間，就能換到「快樂時數」，拿來看電視或用手機。
        改比例要家長密碼，而且只影響之後的閱讀，已經換到的不會變。
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", borderRadius: 14, padding: "14px 12px", fontWeight: 700, flexWrap: "wrap" }}>
        📖 閱讀
        <input aria-label="閱讀分鐘" style={{ ...inputStyle, width: 58, padding: "10px 4px", textAlign: "center" }} type="number" inputMode="numeric" value={read} onChange={(e) => setRead(e.target.value)} />
        分鐘 ＝ 😊
        <input aria-label="快樂分鐘" style={{ ...inputStyle, width: 58, padding: "10px 4px", textAlign: "center" }} type="number" inputMode="numeric" value={play} onChange={(e) => setPlay(e.target.value)} />
        分鐘
      </div>
      <button
        onClick={() => (ok ? (setMsg(""), setAskPin(true)) : setMsg("分鐘數要填 1～240 的整數"))}
        style={{ ...primaryBtnStyle, background: "#94795F", marginTop: 12 }}
      >
        儲存
      </button>
      {msg && <div style={{ textAlign: "center", fontSize: 13, fontWeight: 700, color: "#8A7457", marginTop: 10 }}>{msg}</div>}
      {askPin && <PinPadModal title="更改換算比例" hint="請輸入家長密碼" onSubmit={save} onClose={() => setAskPin(false)} />}
    </div>
  );
}

// ---------------- 特殊任務管理 ----------------
function MissionsManageTab({ kids, missions, pin, refetch }) {
  const [kidId, setKidId] = useState(kids[0]?.id || "");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const kidMap = Object.fromEntries(kids.map((k) => [k.id, k]));
  const statusLabel = { open: "待完成", pending: "審核中", done: "已完成" };
  const statusColor = { open: "#B4A392", pending: "#E8A23D", done: "#3DB88A" };

  const add = async () => {
    if (!kidId || !name.trim() || !Number(amount) || Number(amount) <= 0) return;
    setAdding(true);
    try {
      await addMission(kidId, name.trim(), Number(amount), pin);
      setName("");
      setAmount("");
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setAdding(false);
    }
  };

  const remove = async (id) => {
    setRemovingId(id);
    try {
      await deleteMission(id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setRemovingId(null);
    }
  };

  const startEdit = (m) => {
    setEditingId(m.id);
    setEditName(m.name);
    setEditAmount(String(m.amount));
  };

  const saveEdit = async () => {
    if (!editName.trim() || !Number(editAmount) || Number(editAmount) <= 0) return;
    setSavingEdit(true);
    try {
      await updateMission(editingId, editName.trim(), Number(editAmount), pin);
      setEditingId(null);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
        {missions.map((m) =>
          editingId === m.id ? (
            <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12 }}>
              <span style={{ fontSize: 20 }}>{kidMap[m.kid_id]?.avatar}</span>
              <input style={{ ...inputStyle, flex: 1 }} value={editName} onChange={(e) => setEditName(e.target.value)} />
              <input style={{ ...inputStyle, width: 70 }} type="number" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} />
              <button
                onClick={saveEdit}
                disabled={savingEdit}
                style={{ width: 26, height: 26, borderRadius: "50%", border: "none", background: "#3DB88A", opacity: savingEdit ? 0.5 : 1 }}
              >
                <Check size={14} color="#fff" />
              </button>
              <button onClick={() => setEditingId(null)} disabled={savingEdit} style={{ width: 26, height: 26, borderRadius: "50%", border: "none", background: "#F7F1E9" }}>
                <X size={14} color="#B4A392" />
              </button>
            </div>
          ) : (
            <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12, fontWeight: 700 }}>
              <span style={{ fontSize: 20 }}>{kidMap[m.kid_id]?.avatar}</span>
              <span style={{ flex: 1 }}>{m.name}</span>
              <span style={{ color: "#3DB88A", fontWeight: 800 }}>+{m.amount}</span>
              <span style={{ fontSize: 11, color: statusColor[m.status], fontWeight: 800 }}>{statusLabel[m.status]}</span>
              {m.status === "open" && (
                <button onClick={() => startEdit(m)} style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F1E7DC" }}>
                  <Pencil size={12} color="#8A7457" />
                </button>
              )}
              <button
                onClick={() => remove(m.id)}
                disabled={removingId === m.id}
                style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F7F1E9", opacity: removingId === m.id ? 0.5 : 1 }}
              >
                <X size={14} color="#B4A392" />
              </button>
            </div>
          )
        )}
      </div>

      <label style={labelStyle}>指定小孩</label>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {kids.map((k) => (
          <button
            key={k.id}
            onClick={() => setKidId(k.id)}
            style={{
              flex: 1,
              padding: "8px 6px",
              borderRadius: 10,
              border: "none",
              fontWeight: 700,
              fontSize: 13,
              background: kidId === k.id ? "#5A4632" : "#F1E7DC",
              color: kidId === k.id ? "#fff" : "#8A7457",
            }}
          >
            {k.avatar} {k.name}
          </button>
        ))}
      </div>
      <label style={labelStyle}>新增特殊任務</label>
      <div style={{ display: "flex", gap: 8 }}>
        <input style={{ ...inputStyle, flex: 1 }} placeholder="任務名稱" value={name} onChange={(e) => setName(e.target.value)} />
        <input style={{ ...inputStyle, width: 90 }} type="number" placeholder="金額" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <button onClick={add} disabled={adding} style={{ ...primaryBtnStyle, background: "#E86A3A", marginTop: 10, opacity: adding ? 0.6 : 1 }}>
        {adding ? "新增中..." : "新增任務"}
      </button>
    </div>
  );
}

// ---------------- 定期收支（零用錢 / 固定支出 / 利息） ----------------
function RecurringManageTab({ kids, allowanceRules, expenseRules, pin, refetch }) {
  const kidMap = Object.fromEntries(kids.map((k) => [k.id, k]));

  const [allowanceKidId, setAllowanceKidId] = useState(kids[0]?.id || "");
  const [allowanceAmount, setAllowanceAmount] = useState("");
  const [allowanceFrequency, setAllowanceFrequency] = useState("weekly");
  const [allowanceDayOfWeek, setAllowanceDayOfWeek] = useState(0);
  const [allowanceDayOfMonth, setAllowanceDayOfMonth] = useState("1");
  const [addingAllowance, setAddingAllowance] = useState(false);
  const [removingAllowanceId, setRemovingAllowanceId] = useState(null);

  const [expenseKidId, setExpenseKidId] = useState(kids[0]?.id || "");
  const [expenseName, setExpenseName] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseDayOfMonth, setExpenseDayOfMonth] = useState("1");
  const [addingExpense, setAddingExpense] = useState(false);
  const [removingExpenseId, setRemovingExpenseId] = useState(null);

  const [rateInputs, setRateInputs] = useState({});
  const [savingRateId, setSavingRateId] = useState(null);

  const [editingAllowanceId, setEditingAllowanceId] = useState(null);
  const [editAllowanceAmount, setEditAllowanceAmount] = useState("");
  const [editAllowanceFrequency, setEditAllowanceFrequency] = useState("weekly");
  const [editAllowanceDayOfWeek, setEditAllowanceDayOfWeek] = useState(0);
  const [editAllowanceDayOfMonth, setEditAllowanceDayOfMonth] = useState("1");
  const [savingAllowanceEdit, setSavingAllowanceEdit] = useState(false);

  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [editExpenseName, setEditExpenseName] = useState("");
  const [editExpenseAmount, setEditExpenseAmount] = useState("");
  const [editExpenseDayOfMonth, setEditExpenseDayOfMonth] = useState("1");
  const [savingExpenseEdit, setSavingExpenseEdit] = useState(false);

  const addAllowance = async () => {
    const amt = Number(allowanceAmount);
    if (!allowanceKidId || !amt || amt <= 0) return;
    setAddingAllowance(true);
    try {
      await addAllowanceRule(
        allowanceKidId,
        amt,
        allowanceFrequency,
        allowanceFrequency === "weekly" ? Number(allowanceDayOfWeek) : null,
        allowanceFrequency === "monthly" ? Number(allowanceDayOfMonth) : null,
        pin
      );
      setAllowanceAmount("");
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setAddingAllowance(false);
    }
  };

  const removeAllowance = async (id) => {
    setRemovingAllowanceId(id);
    try {
      await deleteAllowanceRule(id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setRemovingAllowanceId(null);
    }
  };

  const addExpense = async () => {
    const amt = Number(expenseAmount);
    if (!expenseKidId || !expenseName.trim() || !amt || amt <= 0) return;
    setAddingExpense(true);
    try {
      await addExpenseRule(expenseKidId, expenseName.trim(), amt, Number(expenseDayOfMonth), pin);
      setExpenseName("");
      setExpenseAmount("");
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setAddingExpense(false);
    }
  };

  const removeExpense = async (id) => {
    setRemovingExpenseId(id);
    try {
      await deleteExpenseRule(id, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setRemovingExpenseId(null);
    }
  };

  const startEditAllowance = (r) => {
    setEditingAllowanceId(r.id);
    setEditAllowanceAmount(String(r.amount));
    setEditAllowanceFrequency(r.frequency);
    setEditAllowanceDayOfWeek(r.day_of_week ?? 0);
    setEditAllowanceDayOfMonth(String(r.day_of_month ?? 1));
  };

  const saveEditAllowance = async () => {
    const amt = Number(editAllowanceAmount);
    if (!amt || amt <= 0) return;
    setSavingAllowanceEdit(true);
    try {
      await updateAllowanceRule(
        editingAllowanceId,
        amt,
        editAllowanceFrequency,
        editAllowanceFrequency === "weekly" ? Number(editAllowanceDayOfWeek) : null,
        editAllowanceFrequency === "monthly" ? Number(editAllowanceDayOfMonth) : null,
        pin
      );
      setEditingAllowanceId(null);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingAllowanceEdit(false);
    }
  };

  const startEditExpense = (r) => {
    setEditingExpenseId(r.id);
    setEditExpenseName(r.name);
    setEditExpenseAmount(String(r.amount));
    setEditExpenseDayOfMonth(String(r.day_of_month));
  };

  const saveEditExpense = async () => {
    if (!editExpenseName.trim() || !Number(editExpenseAmount) || Number(editExpenseAmount) <= 0) return;
    setSavingExpenseEdit(true);
    try {
      await updateExpenseRule(editingExpenseId, editExpenseName.trim(), Number(editExpenseAmount), Number(editExpenseDayOfMonth), pin);
      setEditingExpenseId(null);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingExpenseEdit(false);
    }
  };

  const saveRate = async (kid) => {
    const pct = Number(rateInputs[kid.id] ?? kid.interest_rate * 100);
    if (Number.isNaN(pct) || pct < 0) return;
    setSavingRateId(kid.id);
    try {
      await setInterestRate(kid.id, pct / 100, pin);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingRateId(null);
    }
  };

  return (
    <div>
      <label style={labelStyle}>💸 固定零用錢</label>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
        {allowanceRules.map((r) =>
          editingAllowanceId === r.id ? (
            <div key={r.id} style={{ background: "#fff", padding: "10px 12px", borderRadius: 12 }}>
              <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                {[
                  { id: "weekly", label: "每週" },
                  { id: "monthly", label: "每月" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setEditAllowanceFrequency(opt.id)}
                    style={{
                      flex: 1,
                      padding: "6px 6px",
                      borderRadius: 10,
                      border: "none",
                      fontWeight: 700,
                      fontSize: 12.5,
                      background: editAllowanceFrequency === opt.id ? "#5A4632" : "#F1E7DC",
                      color: editAllowanceFrequency === opt.id ? "#fff" : "#8A7457",
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                {editAllowanceFrequency === "weekly" ? (
                  <select style={{ ...inputStyle, flex: 1 }} value={editAllowanceDayOfWeek} onChange={(e) => setEditAllowanceDayOfWeek(e.target.value)}>
                    {WEEKDAY_LABELS.map((label, i) => (
                      <option key={i} value={i}>
                        每{label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    style={{ ...inputStyle, flex: 1 }}
                    type="number"
                    min={1}
                    max={31}
                    value={editAllowanceDayOfMonth}
                    onChange={(e) => setEditAllowanceDayOfMonth(e.target.value)}
                  />
                )}
                <input style={{ ...inputStyle, width: 90 }} type="number" value={editAllowanceAmount} onChange={(e) => setEditAllowanceAmount(e.target.value)} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={saveEditAllowance}
                  disabled={savingAllowanceEdit}
                  style={{ flex: 1, border: "none", borderRadius: 10, padding: "8px 12px", background: "#3DB88A", color: "#fff", fontWeight: 700, opacity: savingAllowanceEdit ? 0.6 : 1 }}
                >
                  {savingAllowanceEdit ? "儲存中..." : "儲存"}
                </button>
                <button
                  onClick={() => setEditingAllowanceId(null)}
                  disabled={savingAllowanceEdit}
                  style={{ border: "2px solid #E3D3C2", borderRadius: 10, padding: "8px 12px", background: "#fff", fontWeight: 700, color: "#B4A392" }}
                >
                  取消
                </button>
              </div>
            </div>
          ) : (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12, fontWeight: 700 }}>
              <span style={{ fontSize: 20 }}>{kidMap[r.kid_id]?.avatar}</span>
              <span style={{ flex: 1, fontSize: 13 }}>
                {r.frequency === "weekly" ? `每${WEEKDAY_LABELS[r.day_of_week]}` : `每月 ${r.day_of_month} 號`}
              </span>
              <span style={{ color: "#3DB88A", fontWeight: 800 }}>+{r.amount}</span>
              <button onClick={() => startEditAllowance(r)} style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F1E7DC" }}>
                <Pencil size={12} color="#8A7457" />
              </button>
              <button
                onClick={() => removeAllowance(r.id)}
                disabled={removingAllowanceId === r.id}
                style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F7F1E9", opacity: removingAllowanceId === r.id ? 0.5 : 1 }}
              >
                <X size={14} color="#B4A392" />
              </button>
            </div>
          )
        )}
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {kids.map((k) => (
          <button
            key={k.id}
            onClick={() => setAllowanceKidId(k.id)}
            style={{
              flex: 1,
              padding: "8px 6px",
              borderRadius: 10,
              border: "none",
              fontWeight: 700,
              fontSize: 13,
              background: allowanceKidId === k.id ? "#5A4632" : "#F1E7DC",
              color: allowanceKidId === k.id ? "#fff" : "#8A7457",
            }}
          >
            {k.avatar} {k.name}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {[
          { id: "weekly", label: "每週" },
          { id: "monthly", label: "每月" },
        ].map((opt) => (
          <button
            key={opt.id}
            onClick={() => setAllowanceFrequency(opt.id)}
            style={{
              flex: 1,
              padding: "8px 6px",
              borderRadius: 10,
              border: "none",
              fontWeight: 700,
              fontSize: 13,
              background: allowanceFrequency === opt.id ? "#5A4632" : "#F1E7DC",
              color: allowanceFrequency === opt.id ? "#fff" : "#8A7457",
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        {allowanceFrequency === "weekly" ? (
          <select style={{ ...inputStyle, flex: 1 }} value={allowanceDayOfWeek} onChange={(e) => setAllowanceDayOfWeek(e.target.value)}>
            {WEEKDAY_LABELS.map((label, i) => (
              <option key={i} value={i}>
                每{label}
              </option>
            ))}
          </select>
        ) : (
          <input
            style={{ ...inputStyle, flex: 1 }}
            type="number"
            min={1}
            max={31}
            placeholder="每月幾號（1-31）"
            value={allowanceDayOfMonth}
            onChange={(e) => setAllowanceDayOfMonth(e.target.value)}
          />
        )}
        <input style={{ ...inputStyle, width: 90 }} type="number" placeholder="金額" value={allowanceAmount} onChange={(e) => setAllowanceAmount(e.target.value)} />
      </div>
      <button onClick={addAllowance} disabled={addingAllowance} style={{ ...primaryBtnStyle, background: "#3DB88A", opacity: addingAllowance ? 0.6 : 1 }}>
        {addingAllowance ? "新增中..." : "新增零用錢規則"}
      </button>

      <div style={{ height: 1, background: "#F1E7DC", margin: "20px 0" }} />

      <label style={labelStyle}>🏠 固定支出</label>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
        {expenseRules.map((r) =>
          editingExpenseId === r.id ? (
            <div key={r.id} style={{ background: "#fff", padding: "10px 12px", borderRadius: 12 }}>
              <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                <input style={{ ...inputStyle, flex: 1 }} value={editExpenseName} onChange={(e) => setEditExpenseName(e.target.value)} />
                <input style={{ ...inputStyle, width: 90 }} type="number" value={editExpenseAmount} onChange={(e) => setEditExpenseAmount(e.target.value)} />
              </div>
              <input
                style={{ ...inputStyle, marginBottom: 8 }}
                type="number"
                min={1}
                max={31}
                value={editExpenseDayOfMonth}
                onChange={(e) => setEditExpenseDayOfMonth(e.target.value)}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={saveEditExpense}
                  disabled={savingExpenseEdit}
                  style={{ flex: 1, border: "none", borderRadius: 10, padding: "8px 12px", background: "#E85D5D", color: "#fff", fontWeight: 700, opacity: savingExpenseEdit ? 0.6 : 1 }}
                >
                  {savingExpenseEdit ? "儲存中..." : "儲存"}
                </button>
                <button
                  onClick={() => setEditingExpenseId(null)}
                  disabled={savingExpenseEdit}
                  style={{ border: "2px solid #E3D3C2", borderRadius: 10, padding: "8px 12px", background: "#fff", fontWeight: 700, color: "#B4A392" }}
                >
                  取消
                </button>
              </div>
            </div>
          ) : (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12, fontWeight: 700 }}>
              <span style={{ fontSize: 20 }}>{kidMap[r.kid_id]?.avatar}</span>
              <span style={{ flex: 1 }}>{r.name}</span>
              <span style={{ fontSize: 13, color: "#B4A392" }}>每月 {r.day_of_month} 號</span>
              <span style={{ color: "#E85D5D", fontWeight: 800 }}>-{r.amount}</span>
              <button onClick={() => startEditExpense(r)} style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F1E7DC" }}>
                <Pencil size={12} color="#8A7457" />
              </button>
              <button
                onClick={() => removeExpense(r.id)}
                disabled={removingExpenseId === r.id}
                style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F7F1E9", opacity: removingExpenseId === r.id ? 0.5 : 1 }}
              >
                <X size={14} color="#B4A392" />
              </button>
            </div>
          )
        )}
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {kids.map((k) => (
          <button
            key={k.id}
            onClick={() => setExpenseKidId(k.id)}
            style={{
              flex: 1,
              padding: "8px 6px",
              borderRadius: 10,
              border: "none",
              fontWeight: 700,
              fontSize: 13,
              background: expenseKidId === k.id ? "#5A4632" : "#F1E7DC",
              color: expenseKidId === k.id ? "#fff" : "#8A7457",
            }}
          >
            {k.avatar} {k.name}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <input style={{ ...inputStyle, flex: 1 }} placeholder="支出名稱（例如：手機費）" value={expenseName} onChange={(e) => setExpenseName(e.target.value)} />
        <input style={{ ...inputStyle, width: 90 }} type="number" placeholder="金額" value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} />
      </div>
      <input
        style={{ ...inputStyle, marginBottom: 8 }}
        type="number"
        min={1}
        max={31}
        placeholder="每月幾號扣款（1-31）"
        value={expenseDayOfMonth}
        onChange={(e) => setExpenseDayOfMonth(e.target.value)}
      />
      <button onClick={addExpense} disabled={addingExpense} style={{ ...primaryBtnStyle, background: "#E85D5D", opacity: addingExpense ? 0.6 : 1 }}>
        {addingExpense ? "新增中..." : "新增固定支出"}
      </button>

      <div style={{ height: 1, background: "#F1E7DC", margin: "20px 0" }} />

      <label style={labelStyle}>📈 存錢利息（每月 1 號依當時餘額結算）</label>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {kids.map((k) => (
          <div key={k.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", padding: "10px 12px", borderRadius: 12 }}>
            <span style={{ fontSize: 20 }}>{k.avatar}</span>
            <span style={{ flex: 1, fontWeight: 700 }}>{k.name}</span>
            <input
              style={{ ...inputStyle, width: 70 }}
              type="number"
              step="0.1"
              placeholder="%"
              value={rateInputs[k.id] ?? k.interest_rate * 100}
              onChange={(e) => setRateInputs({ ...rateInputs, [k.id]: e.target.value })}
            />
            <span style={{ fontSize: 13, color: "#B4A392" }}>%</span>
            <button
              onClick={() => saveRate(k)}
              disabled={savingRateId === k.id}
              style={{ border: "none", borderRadius: 10, padding: "8px 14px", background: "#94795F", color: "#fff", fontWeight: 700, fontSize: 12.5, opacity: savingRateId === k.id ? 0.6 : 1 }}
            >
              {savingRateId === k.id ? "儲存中..." : "儲存"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------- 設定 ----------------
function SettingsTab({ pin, vapidPublicKey, features, refetch }) {
  const [sitePin1, setSitePin1] = useState("");
  const [sitePin2, setSitePin2] = useState("");
  const [siteMsg, setSiteMsg] = useState("");
  const [savingSite, setSavingSite] = useState(false);

  const [pushOn, setPushOn] = useState(false);
  const [pushMsg, setPushMsg] = useState("");
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    getExistingSubscription()
      .then((sub) => setPushOn(!!sub))
      .catch(() => setPushOn(false));
  }, []);

  const [parentOld, setParentOld] = useState("");
  const [parentNew1, setParentNew1] = useState("");
  const [parentNew2, setParentNew2] = useState("");
  const [parentMsg, setParentMsg] = useState("");
  const [savingParent, setSavingParent] = useState(false);

  // 家長密碼：獎勵轉盤「家長加碼」要用。改的時候要先輸入舊的，
  // 不然小孩自己來這裡改掉，就可以無限加碼轉
  const doChangeParentPin = async () => {
    if (!/^\d{4}$/.test(parentOld)) return setParentMsg("請先輸入目前的家長密碼（4 碼）");
    if (!/^\d{4}$/.test(parentNew1)) return setParentMsg("新密碼需為 4 碼數字");
    if (parentNew1 !== parentNew2) return setParentMsg("兩次新密碼不一致");
    setSavingParent(true);
    try {
      await changePin(parentNew1, parentOld);
      setParentOld("");
      setParentNew1("");
      setParentNew2("");
      setParentMsg("家長密碼已更新 ✅");
    } catch (e) {
      setParentMsg(e.message === "密碼錯誤" ? "目前的家長密碼不對" : e.message);
    } finally {
      setSavingParent(false);
    }
  };

  const doChangeSitePin = async () => {
    if (sitePin1.length !== 4 || !/^\d{4}$/.test(sitePin1)) return setSiteMsg("密碼需為 4 碼數字");
    if (sitePin1 !== sitePin2) return setSiteMsg("兩次密碼不一致");
    setSavingSite(true);
    try {
      await changeSitePin(sitePin1, pin);
      setSitePin(sitePin1); // 更新本機儲存，避免自己被登出
      setSitePin1("");
      setSitePin2("");
      setSiteMsg("密碼已更新 ✅（其他裝置下次開啟要用新密碼）");
    } catch (e) {
      setSiteMsg(e.message);
    } finally {
      setSavingSite(false);
    }
  };

  const turnOnPush = async () => {
    setPushBusy(true);
    setPushMsg("");
    try {
      await subscribePush(vapidPublicKey, navigator.userAgent.slice(0, 80));
      setPushOn(true);
      setPushMsg("已開啟 ✅ 之後發零用錢、發利息、今日責任沒完成都會通知這支手機");
    } catch (e) {
      setPushMsg(e.message);
    } finally {
      setPushBusy(false);
    }
  };

  const turnOffPush = async () => {
    setPushBusy(true);
    setPushMsg("");
    try {
      await unsubscribePush();
      setPushOn(false);
      setPushMsg("已關閉這支手機的通知");
    } catch (e) {
      setPushMsg(e.message);
    } finally {
      setPushBusy(false);
    }
  };

  // 功能開關：存在資料庫，所有手機一起生效
  const [featureBusy, setFeatureBusy] = useState("");
  const toggleFeature = async (key) => {
    setFeatureBusy(key);
    try {
      await setFeature(key, !features[key]);
      await refetch();
    } catch (e) {
      alert(e.message);
    } finally {
      setFeatureBusy("");
    }
  };

  const supported = pushSupported();
  const needsInstall = isIOS() && !isStandalone();

  return (
    <div>
      <label style={labelStyle}>👀 要顯示的功能</label>
      <div style={{ fontSize: 12.5, color: "#B4A392", lineHeight: 1.7, marginBottom: 10 }}>
        關掉只是把入口藏起來，設定好的選項都會留著，之後打開就恢復。所有手機一起生效。
      </div>
      {[
        { key: "spinWheel", title: "🎡 小轉盤", desc: "總覽上方，用來決定事情" },
        { key: "rewardWheel", title: "🎁 獎勵轉盤", desc: "小孩卡片的「轉盤」、今日責任做完後的轉盤" },
      ].map((f) => {
        const on = features[f.key];
        const busy = featureBusy === f.key;
        return (
          <button
            key={f.key}
            onClick={() => toggleFeature(f.key)}
            disabled={!!featureBusy}
            role="switch"
            aria-checked={on}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 12px",
              marginBottom: 8,
              borderRadius: 12,
              border: "2px solid #F1E7DC",
              background: "#fff",
              textAlign: "left",
              opacity: featureBusy && !busy ? 0.6 : 1,
            }}
          >
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#5A4632" }}>{f.title}</div>
              <div style={{ fontSize: 11.5, color: "#B4A392", marginTop: 2 }}>{f.desc}</div>
            </div>
            <span style={{ fontSize: 12, fontWeight: 800, color: on ? "#3DB88A" : "#B4A392", minWidth: 36, textAlign: "right" }}>
              {busy ? "…" : on ? "顯示" : "隱藏"}
            </span>
            <span style={{ width: 44, height: 26, borderRadius: 13, background: on ? "#3DB88A" : "#D9CFC4", position: "relative", flexShrink: 0, transition: "background .2s" }}>
              <span style={{ position: "absolute", top: 3, left: on ? 21 : 3, width: 20, height: 20, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.2)", transition: "left .2s" }} />
            </span>
          </button>
        );
      })}
      <div style={{ fontSize: 11.5, color: "#B4A392", lineHeight: 1.6 }}>
        獎勵轉盤藏起來後，小寵物每天的禮物還是會從獎勵轉盤的選項裡抽。
      </div>

      <div style={{ height: 1, background: "#F1E7DC", margin: "20px 0" }} />

      <label style={labelStyle}>🔔 手機推播通知</label>
      <div style={{ fontSize: 12.5, color: "#B4A392", lineHeight: 1.7, marginBottom: 10 }}>
        開啟後，發放零用錢、結算利息、傍晚還沒完成今日責任時，都會直接推播到這支手機。
        每支手機都要各自開啟一次。
      </div>

      {!supported && (
        <div style={{ fontSize: 13, fontWeight: 700, color: "#E85D5D" }}>這個瀏覽器不支援推播通知</div>
      )}

      {supported && needsInstall && (
        <div style={{ background: "#FFF6F0", border: "2px solid #FFE1CC", borderRadius: 12, padding: "10px 12px", fontSize: 12.5, color: "#8A6E3D", lineHeight: 1.7 }}>
          iPhone 要先把這個網站「加到主畫面」，再從主畫面的圖示打開，才能開啟推播通知。
          （Safari 下方分享按鈕 → 加入主畫面）
        </div>
      )}

      {supported && !needsInstall && (
        <button
          onClick={pushOn ? turnOffPush : turnOnPush}
          disabled={pushBusy}
          style={{ ...primaryBtnStyle, background: pushOn ? "#B4A392" : "#3DB88A", opacity: pushBusy ? 0.6 : 1 }}
        >
          {pushBusy ? "處理中..." : pushOn ? "關閉這支手機的通知" : "開啟手機推播通知"}
        </button>
      )}

      {pushMsg && <div style={{ marginTop: 8, fontSize: 13, fontWeight: 700, color: "#8A6E3D" }}>{pushMsg}</div>}

      <div style={{ height: 1, background: "#F1E7DC", margin: "20px 0" }} />

      <label style={labelStyle}>🔒 修改進站密碼（打開 App 時要輸入的那組）</label>
      <input style={{ ...inputStyle, marginBottom: 8 }} placeholder="新密碼（4碼數字）" maxLength={4} value={sitePin1} onChange={(e) => setSitePin1(e.target.value.replace(/\D/g, ""))} />
      <input style={inputStyle} placeholder="再輸入一次" maxLength={4} value={sitePin2} onChange={(e) => setSitePin2(e.target.value.replace(/\D/g, ""))} />
      <button onClick={doChangeSitePin} disabled={savingSite} style={{ ...primaryBtnStyle, background: "#5A4632", marginTop: 10, opacity: savingSite ? 0.6 : 1 }}>
        {savingSite ? "更新中..." : "更新進站密碼"}
      </button>
      {siteMsg && <div style={{ marginTop: 8, fontSize: 13, fontWeight: 700, color: "#8A6E3D" }}>{siteMsg}</div>}

      <div style={{ height: 1, background: "#F1E7DC", margin: "20px 0" }} />

      <label style={labelStyle}>🔑 修改家長密碼（獎勵轉盤「家長加碼」用）</label>
      <div style={{ fontSize: 11.5, color: "#B4A392", marginBottom: 8, lineHeight: 1.6 }}>
        沒改過的話預設是 0000，建議改掉，不然小孩猜得到。
      </div>
      <input style={{ ...inputStyle, marginBottom: 8 }} type="password" inputMode="numeric" placeholder="目前的家長密碼" maxLength={4} value={parentOld} onChange={(e) => setParentOld(e.target.value.replace(/\D/g, ""))} />
      <input style={{ ...inputStyle, marginBottom: 8 }} type="password" inputMode="numeric" placeholder="新密碼（4碼數字）" maxLength={4} value={parentNew1} onChange={(e) => setParentNew1(e.target.value.replace(/\D/g, ""))} />
      <input style={inputStyle} type="password" inputMode="numeric" placeholder="再輸入一次" maxLength={4} value={parentNew2} onChange={(e) => setParentNew2(e.target.value.replace(/\D/g, ""))} />
      <button onClick={doChangeParentPin} disabled={savingParent} style={{ ...primaryBtnStyle, background: "#5A4632", marginTop: 10, opacity: savingParent ? 0.6 : 1 }}>
        {savingParent ? "更新中..." : "更新家長密碼"}
      </button>
      {parentMsg && <div style={{ marginTop: 8, fontSize: 13, fontWeight: 700, color: "#8A6E3D" }}>{parentMsg}</div>}
    </div>
  );
}

const labelStyle = { display: "block", fontSize: 12, fontWeight: 800, color: "#8A7457", marginBottom: 6, marginTop: 12 };
const inputStyle = { width: "100%", padding: "10px 12px", borderRadius: 10, border: "2px solid #F1E7DC", fontSize: 15, outline: "none" };
const primaryBtnStyle = { width: "100%", padding: 12, borderRadius: 12, border: "none", color: "#fff", fontWeight: 800, fontSize: 15 };
