import React, { useState } from "react";
import { ChevronLeft, Ticket } from "lucide-react";
import { useCoupon } from "../api/client";
import { themeOf, formatDate } from "../utils/format";

// 券夾：轉盤抽到但當下用不到的獎勵會存成一張券放在這裡，
// 想用的時候再核銷（用掉就不能再用）。同一種券疊在一起顯示「× 幾張」。
export default function CouponScreen({ kid, coupons, onBack, refetch }) {
  const [usingId, setUsingId] = useState(null);
  const theme = themeOf(kid.theme_id);

  const unused = coupons.filter((c) => c.status === "unused");
  const used = coupons.filter((c) => c.status === "used");

  // 同名的券放一起；用的時候先用最早抽到的那張
  const groups = [];
  unused.forEach((c) => {
    let g = groups.find((x) => x.label === c.label);
    if (!g) groups.push((g = { label: c.label, items: [] }));
    g.items.push(c);
  });
  groups.forEach((g) => g.items.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))));

  const spend = async (group) => {
    const coupon = group.items[0];
    const left = group.items.length - 1;
    if (!window.confirm(`要使用一張「${coupon.label}」嗎？用掉之後就不能再用了。${left > 0 ? `\n（用完還剩 ${left} 張）` : ""}`)) return;
    setUsingId(coupon.id);
    try {
      await useCoupon(coupon.id);
      await refetch();
    } catch (err) {
      alert(err.message || "使用失敗");
    } finally {
      setUsingId(null);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "#FBF6EF" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 14px 8px" }}>
        <button onClick={onBack} style={{ background: "#F1E7DC", border: "none", borderRadius: 10, width: 34, height: 34 }}>
          <ChevronLeft size={22} color="#5A4632" />
        </button>
        <span style={{ fontFamily: "'Baloo 2', sans-serif", fontWeight: 800, fontSize: 17 }}>
          {kid.avatar} 券夾
        </span>
      </div>

      <div style={{ padding: "8px 18px 40px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
          <Ticket size={17} color="#94795F" />
          <span style={{ fontWeight: 800, color: "#8A7457" }}>可以使用的券（{unused.length} 張）</span>
        </div>

        {unused.length === 0 && (
          <div style={{ textAlign: "center", color: "#B4A392", padding: "26px 0", fontSize: 13.5, lineHeight: 1.9 }}>
            目前沒有券
            <br />
            <span style={{ fontSize: 12.5, color: "#C4B4A0" }}>每天把今日責任全部完成，就可以轉獎勵轉盤抽券</span>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {groups.map((g) => {
            const busy = g.items.some((c) => c.id === usingId);
            const count = g.items.length;
            return (
            <div
              key={g.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                background: "#FFF9F2",
                border: "2px dashed #E8C9A8",
                borderRadius: 16,
                padding: "14px 16px",
                opacity: busy ? 0.5 : 1,
              }}
            >
              <span style={{ fontSize: 24 }}>🎟️</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 15.5 }}>
                  {g.label}
                  {count > 1 && (
                    <span style={{ marginLeft: 6, color: theme.accentDark, fontFamily: "'Baloo 2', sans-serif", fontSize: 16 }}>× {count}</span>
                  )}
                </div>
                <div style={{ fontSize: 11.5, color: "#B4A392", marginTop: 2 }}>
                  {count > 1 ? `最早一張 ${formatDate(g.items[0].created_at)} 抽到` : `${formatDate(g.items[0].created_at)} 抽到`}
                </div>
              </div>
              <button
                onClick={() => spend(g)}
                disabled={busy}
                style={{ border: "none", borderRadius: 12, padding: "11px 18px", background: theme.accentDark, color: "#fff", fontWeight: 800, fontSize: 14 }}
              >
                使用
              </button>
            </div>
            );
          })}
        </div>

        {used.length > 0 && (
          <>
            <div style={{ fontWeight: 800, color: "#8A7457", fontSize: 13.5, margin: "26px 0 10px" }}>最近用掉的券</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {used.map((c) => (
                <div
                  key={c.id}
                  style={{ display: "flex", alignItems: "center", gap: 10, background: "#F7F1E9", borderRadius: 14, padding: "11px 14px" }}
                >
                  <span style={{ fontSize: 17, opacity: 0.5 }}>🎟️</span>
                  <span style={{ flex: 1, fontWeight: 700, color: "#B4A392", textDecoration: "line-through" }}>{c.label}</span>
                  {c.used_at && <span style={{ fontSize: 11, color: "#C4B4A0" }}>{formatDate(c.used_at)} 用掉</span>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
