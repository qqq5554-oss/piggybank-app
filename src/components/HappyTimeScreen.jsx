import React, { useState } from "react";
import { ChevronLeft, X } from "lucide-react";
import { logReading, useHappyTime, deleteHappyLog } from "../api/client";
import { themeOf, formatDate } from "../utils/format";
import { HAPPY_KINDS, happyFromReading, isValidMinutes } from "../../lib/happyTime.js";
import PinPadModal from "./PinPadModal";

const READ_PRESETS = [10, 15, 20, 30, 45, 60];
const USE_PRESETS = [5, 10, 15, 20, 30, 60];

// 閱讀換快樂時數：記錄讀了多久 → 換成可以看電視、用手機的分鐘數 → 用的時候扣掉
export default function HappyTimeScreen({ kid, balance, logs, rate, onBack, refetch }) {
  const theme = themeOf(kid.theme_id);
  const [readMin, setReadMin] = useState("");
  const [book, setBook] = useState("");
  const [kind, setKind] = useState("tv");
  const [useMin, setUseMin] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [deleting, setDeleting] = useState(null);

  const readValid = isValidMinutes(Number(readMin));
  const earned = readValid ? happyFromReading(Number(readMin), rate) : 0;
  const useValid = isValidMinutes(Number(useMin));
  const enough = Number(useMin) <= balance;

  const run = async (fn) => {
    setBusy(true);
    setMsg("");
    try {
      await fn();
      await refetch();
    } catch (e) {
      alert(e.message || "操作失敗");
    } finally {
      setBusy(false);
    }
  };

  const doRead = () => {
    if (!window.confirm(`${kid.name}讀了 ${readMin} 分鐘的書嗎？`)) return;
    run(async () => {
      const res = await logReading(kid.id, Number(readMin), book);
      setReadMin("");
      setBook("");
      setMsg(`太棒了！多了 ${res.earned} 分鐘快樂時數 🎉`);
    });
  };

  const doUse = () => {
    const k = HAPPY_KINDS[kind];
    if (!window.confirm(`要用 ${useMin} 分鐘${k.label}嗎？\n（用完還剩 ${balance - Number(useMin)} 分鐘）`)) return;
    run(async () => {
      await useHappyTime(kid.id, kind, Number(useMin));
      setMsg(`${k.emoji} 可以${k.label} ${useMin} 分鐘，好好享受！`);
      setUseMin("");
    });
  };

  const chips = (values, value, onPick, disabledFn = () => false) => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
      {values.map((m) => {
        const on = Number(value) === m;
        return (
          <button
            key={m}
            onClick={() => onPick(String(m))}
            disabled={disabledFn(m)}
            style={{
              border: `2px solid ${on ? theme.accent : "#F1E7DC"}`,
              borderRadius: 12,
              padding: "9px 0",
              background: on ? theme.bg : "#fff",
              color: on ? theme.accentDark : "#8A7457",
              fontWeight: 800,
              fontSize: 14,
              opacity: disabledFn(m) ? 0.35 : 1,
            }}
          >
            {m}
          </button>
        );
      })}
    </div>
  );

  const card = { background: "#fff", borderRadius: 18, padding: 16, marginBottom: 14 };
  const heading = { fontWeight: 800, fontSize: 15.5, color: "#5A4632", marginBottom: 10 };
  const input = { width: "100%", boxSizing: "border-box", border: "2px solid #F1E7DC", borderRadius: 12, padding: "10px 12px", fontSize: 16, marginTop: 8, background: "#fff" };
  const mainBtn = (on) => ({
    width: "100%",
    marginTop: 12,
    border: "none",
    borderRadius: 14,
    padding: 14,
    background: on ? theme.accentDark : "#E3D3C2",
    color: "#fff",
    fontWeight: 800,
    fontSize: 15.5,
  });

  return (
    <div style={{ minHeight: "100vh", background: "#FBF6EF" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 14px 8px" }}>
        <button onClick={onBack} aria-label="返回" style={{ background: "#F1E7DC", border: "none", borderRadius: 10, width: 34, height: 34 }}>
          <ChevronLeft size={22} color="#5A4632" />
        </button>
        <span style={{ fontFamily: "'Baloo 2', sans-serif", fontWeight: 800, fontSize: 17 }}>{kid.avatar} 快樂時數</span>
      </div>

      <div style={{ padding: "8px 18px 40px" }}>
        <div style={{ background: theme.bg, border: `2px solid ${theme.accent}`, borderRadius: 20, padding: "18px 16px", textAlign: "center", marginBottom: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#8A7457" }}>還可以用</div>
          <div style={{ fontFamily: "'Baloo 2', sans-serif", fontWeight: 800, fontSize: 40, color: theme.accentDark, lineHeight: 1.2 }}>
            {balance} <span style={{ fontSize: 18 }}>分鐘</span>
          </div>
          <div style={{ fontSize: 12.5, color: "#8A7457", marginTop: 2 }}>
            📖 讀 {rate.read} 分鐘 ＝ 😊 {rate.play} 分鐘
          </div>
        </div>

        {msg && (
          <div style={{ background: "#EAF8F2", color: "#2A9670", borderRadius: 14, padding: "12px 14px", fontWeight: 800, textAlign: "center", fontSize: 14, marginBottom: 14 }}>
            {msg}
          </div>
        )}

        <div style={card}>
          <div style={heading}>📖 我讀了幾分鐘？</div>
          {chips(READ_PRESETS, readMin, setReadMin)}
          <input style={input} type="number" inputMode="numeric" placeholder="或自己輸入分鐘數" value={readMin} onChange={(e) => setReadMin(e.target.value)} />
          <input style={input} placeholder="讀了哪本書？（可以不填）" maxLength={60} value={book} onChange={(e) => setBook(e.target.value)} />
          <button onClick={doRead} disabled={busy || earned < 1} style={mainBtn(!busy && earned >= 1)}>
            {earned >= 1 ? `換 ${earned} 分鐘快樂時數` : readValid ? "再多讀一下才能換" : "選閱讀時間"}
          </button>
        </div>

        <div style={card}>
          <div style={heading}>😊 使用快樂時數</div>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            {Object.entries(HAPPY_KINDS).map(([id, k]) => (
              <button
                key={id}
                onClick={() => setKind(id)}
                style={{
                  flex: 1,
                  border: `2px solid ${kind === id ? theme.accent : "#F1E7DC"}`,
                  borderRadius: 14,
                  padding: "11px 0",
                  background: kind === id ? theme.bg : "#fff",
                  color: kind === id ? theme.accentDark : "#8A7457",
                  fontWeight: 800,
                  fontSize: 14.5,
                }}
              >
                {k.emoji} {k.label}
              </button>
            ))}
          </div>
          {chips(USE_PRESETS, useMin, setUseMin, (m) => m > balance)}
          <input style={input} type="number" inputMode="numeric" placeholder="或自己輸入分鐘數" value={useMin} onChange={(e) => setUseMin(e.target.value)} />
          <button onClick={doUse} disabled={busy || !useValid || !enough} style={mainBtn(!busy && useValid && enough)}>
            {balance <= 0 ? "先讀書換時數吧" : !useValid ? "選使用時間" : enough ? `用 ${useMin} 分鐘` : "快樂時數不夠"}
          </button>
        </div>

        <div style={{ fontWeight: 800, color: "#8A7457", fontSize: 13.5, margin: "22px 0 10px" }}>最近 30 天的紀錄</div>
        {logs.length === 0 && <div style={{ textAlign: "center", color: "#B4A392", fontSize: 13, padding: "14px 0" }}>還沒有紀錄，去讀本書吧！</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {logs.map((l) => {
            const k = HAPPY_KINDS[l.kind];
            return (
              <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 10, background: "#fff", borderRadius: 14, padding: "11px 12px" }}>
                <span style={{ fontSize: 20 }}>{k ? k.emoji : "📖"}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, overflowWrap: "anywhere" }}>
                    {k ? k.label : "閱讀"} {l.minutes} 分鐘{l.note ? `・${l.note}` : ""}
                  </div>
                  <div style={{ fontSize: 11, color: "#B4A392", marginTop: 2 }}>{formatDate(l.created_at)}</div>
                </div>
                <span style={{ fontWeight: 800, fontSize: 14, color: l.happy_delta > 0 ? "#2A9670" : "#E86A3A" }}>
                  {l.happy_delta > 0 ? "+" : ""}
                  {l.happy_delta}
                </span>
                <button onClick={() => setDeleting(l)} aria-label="刪除紀錄" style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "#F7F1E9", padding: 0 }}>
                  <X size={13} color="#B4A392" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {deleting && (
        <PinPadModal
          title="刪除這筆紀錄"
          hint={`快樂時數會跟著${deleting.happy_delta > 0 ? "扣回" : "加回"} ${Math.abs(deleting.happy_delta)} 分鐘\n請輸入家長密碼`}
          onSubmit={async (pin) => {
            await deleteHappyLog(deleting.id, pin);
            await refetch();
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
