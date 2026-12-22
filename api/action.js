import { neon } from "@neondatabase/serverless";
import { pickWeightedIndex } from "../lib/weightedPick.js";
import { chestStatus } from "../lib/streak.js";
import { HAPPY_KINDS, isValidMinutes, happyFromReading, parseHappyRate } from "../lib/happyTime.js";
import { PET_SPECIES, PET_DEFAULT_NAMES, petStage } from "../lib/petRules.js";

const sql = neon(process.env.DATABASE_URL);

// 家長專區的 PIN 已經取消，大部分操作只要通過「進站密碼」就能執行。
// 只有少數「小孩不能自己做」的動作放在這裡，要再輸入家長密碼：
// - 加碼轉獎勵轉盤（不用完成責任就能轉）
// - 改家長密碼本身（要先輸入舊的，不然小孩改掉就能自己無限轉）
// - 換寵物（重新選蛋），不然小孩會一直換
// - 刪快樂時數的紀錄，不然小孩把「用掉的」刪掉時數就回來了
// - 改閱讀換快樂時數的比例
const PARENT_ACTIONS = new Set(["spin_reward_wheel_bonus", "change_pin", "reset_pet", "delete_happy_log", "set_happy_rate"]);

// 轉盤格子的 emoji：最多兩個字元，空字串一律存成 null，
// 這樣「沒設 emoji」在資料庫裡只有一種樣子
function cleanEmoji(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return null;
  return [...trimmed].slice(0, 2).join("");
}

// 獎勵轉盤抽一格：weight 就是「這格佔幾份」，份數多的比較容易中。
// 抽獎在後端決定，重新整理也沒辦法重抽。
async function drawRewardOption() {
  const options = await sql`select * from reward_wheel_options order by sort_order, created_at`;
  if (options.length === 0) return null;
  return options[pickWeightedIndex(options.map((o) => o.weight ?? 1))];
}

// 把抽中的那一格發給小孩：有給⭐或錢的直接入帳；其他的（例如「今天你選晚餐」）
// 不一定當下能用，所以發一張兌換券進券夾，之後再核銷
function prizeQueries(kidId, win, { source, reasonPrefix }) {
  const points = Number(win.reward_points) || 0;
  const money = Number(win.reward_money) || 0;
  const issueCoupon = points === 0 && money === 0;
  const queries = [];
  if (issueCoupon) {
    queries.push(sql`insert into coupons (kid_id, label, source) values (${kidId}, ${win.label}, ${source})`);
  }
  if (points > 0) {
    queries.push(sql`
      insert into character_point_logs (kid_id, delta, reason)
      values (${kidId}, ${win.reward_points}, ${reasonPrefix + win.label})
    `);
    queries.push(sql`update kids set character_points = character_points + ${win.reward_points} where id = ${kidId}`);
  }
  if (money > 0) {
    queries.push(sql`
      insert into transactions (kid_id, type, amount, note)
      values (${kidId}, 'income', ${win.reward_money}, ${reasonPrefix + win.label})
    `);
    queries.push(sql`update kids set balance = balance + ${win.reward_money} where id = ${kidId}`);
  }
  return { queries, issueCoupon };
}

async function checkPin(pin) {
  const rows = await sql`select value from app_settings where key = 'parent_pin'`;
  return rows[0]?.value === pin;
}

async function checkSitePin(sitePin) {
  const rows = await sql`select value from app_settings where key = 'site_pin'`;
  return rows[0]?.value === sitePin;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { action, pin, sitePin, payload = {} } = req.body || {};
  if (!action) return res.status(400).json({ error: "缺少 action" });

  try {
    // 全站密碼先驗證（verify_site_pin 本身除外，因為它就是在測試密碼對不對）
    if (action !== "verify_site_pin") {
      const siteOk = await checkSitePin(sitePin);
      if (!siteOk) return res.status(401).json({ error: "網站密碼錯誤" });
    }

    // 家長專屬操作再驗證家長密碼
    if (PARENT_ACTIONS.has(action)) {
      const ok = await checkPin(pin);
      if (!ok) return res.status(401).json({ error: "密碼錯誤" });
    }

    switch (action) {
      case "verify_site_pin": {
        const ok = await checkSitePin(sitePin);
        return res.status(200).json({ ok });
      }
      // ------- 小孩可執行的操作（不需密碼） -------
      case "request_chore": {
        const { kidId, choreId, choreName, amount } = payload;
        await sql`
          insert into pending_chores (kid_id, chore_id, chore_name, amount)
          values (${kidId}, ${choreId}, ${choreName}, ${amount})
        `;
        break;
      }
      case "complete_chore_direct": {
        // 家長直接操作 App 幫小孩記錄家事完成，跳過「送出待審核」，
        // 點擊時前端已經跳出確認視窗，這裡直接入帳。
        const { kidId, choreName, amount } = payload;
        await sql.transaction([
          sql`
            insert into transactions (kid_id, type, amount, note)
            values (${kidId}, 'income', ${amount}, ${"家事：" + choreName})
          `,
          sql`update kids set balance = balance + ${amount} where id = ${kidId}`,
        ]);
        break;
      }
      case "set_goal": {
        const { kidId, goalName, goalAmount } = payload;
        await sql`
          update kids set goal_name = ${goalName}, goal_amount = ${goalAmount}
          where id = ${kidId}
        `;
        break;
      }
      case "toggle_responsibility": {
        const { kidId, responsibilityId } = payload;
        const rows = await sql`
          select r.points, r.name, rl.id as log_id
          from responsibilities r
          left join responsibility_logs rl
            on rl.responsibility_id = r.id and rl.kid_id = ${kidId} and rl.log_date = current_date
          where r.id = ${responsibilityId}
        `;
        const r = rows[0];
        if (!r) return res.status(404).json({ error: "找不到這項責任" });

        if (r.log_id) {
          await sql.transaction([
            sql`delete from responsibility_logs where id = ${r.log_id}`,
            sql`insert into character_point_logs (kid_id, delta, reason) values (${kidId}, ${-r.points}, ${"取消打卡：" + r.name})`,
            sql`update kids set character_points = character_points - ${r.points} where id = ${kidId}`,
          ]);
        } else {
          await sql.transaction([
            sql`insert into responsibility_logs (kid_id, responsibility_id, log_date) values (${kidId}, ${responsibilityId}, current_date)`,
            sql`insert into character_point_logs (kid_id, delta, reason) values (${kidId}, ${r.points}, ${"完成：" + r.name})`,
            sql`update kids set character_points = character_points + ${r.points} where id = ${kidId}`,
          ]);
        }
        break;
      }
      case "redeem_reward": {
        // 小孩用責任值兌換獎勵：先鎖定成本足夠才扣點，避免點數變負數。
        const { kidId, rewardItemId } = payload;
        const rows = await sql`select name, points_cost, active from reward_items where id = ${rewardItemId}`;
        const item = rows[0];
        if (!item || !item.active) return res.status(404).json({ error: "找不到這個兌換項目" });

        const updated = await sql`
          update kids set character_points = character_points - ${item.points_cost}
          where id = ${kidId} and character_points >= ${item.points_cost}
          returning id
        `;
        if (!updated[0]) return res.status(400).json({ error: "責任值不足，無法兌換" });

        await sql`insert into character_point_logs (kid_id, delta, reason) values (${kidId}, ${-item.points_cost}, ${"兌換：" + item.name})`;
        break;
      }
      case "request_mission_complete": {
        const rows = await sql`
          update missions set status = 'pending'
          where id = ${payload.missionId} and status = 'open'
          returning id
        `;
        if (!rows[0]) return res.status(400).json({ error: "任務狀態不正確" });
        break;
      }
      case "verify_pin": {
        const ok = await checkPin(pin);
        return res.status(200).json({ ok });
      }

      // ------- 家長專屬操作（已驗證密碼） -------
      case "approve_chore": {
        const { pendingId } = payload;
        const rows = await sql`select * from pending_chores where id = ${pendingId}`;
        const p = rows[0];
        if (!p) return res.status(404).json({ error: "找不到這筆申請" });

        await sql.transaction([
          sql`
            insert into transactions (kid_id, type, amount, note)
            values (${p.kid_id}, 'income', ${p.amount}, ${"家事：" + p.chore_name})
          `,
          sql`update kids set balance = balance + ${p.amount} where id = ${p.kid_id}`,
          sql`delete from pending_chores where id = ${pendingId}`,
        ]);
        break;
      }
      case "reject_chore": {
        await sql`delete from pending_chores where id = ${payload.pendingId}`;
        break;
      }
      case "adjust_balance": {
        const { kidId, type, amount, note } = payload;
        const delta = type === "income" ? amount : -amount;
        await sql.transaction([
          sql`
            insert into transactions (kid_id, type, amount, note)
            values (${kidId}, ${type}, ${amount}, ${note})
          `,
          sql`update kids set balance = balance + ${delta} where id = ${kidId}`,
        ]);
        break;
      }
      case "add_kid": {
        const { name, avatar, themeId } = payload;
        await sql`
          insert into kids (name, avatar, theme_id, balance, sort_order)
          values (${name}, ${avatar}, ${themeId}, 0, coalesce((select max(sort_order) + 1 from kids), 1))
        `;
        // 新的小孩也發一隻寵物（寵物的 SQL 還沒跑的話就先略過，不影響新增小孩）
        await sql`insert into pets (kid_id) select id from kids on conflict (kid_id) do nothing`.catch(() => {});
        break;
      }
      case "reorder_kids": {
        // 前端傳來排好的 id 陣列，依序寫回 sort_order。
        // 首頁的順序只看這個欄位，加錢扣錢都不會影響。
        const ids = payload.ids || [];
        await sql.transaction(ids.map((id, i) => sql`update kids set sort_order = ${i + 1} where id = ${id}`));
        break;
      }
      case "update_kid": {
        const { kidId, name, avatar, themeId } = payload;
        await sql`
          update kids set
            name = coalesce(${name}, name),
            avatar = coalesce(${avatar}, avatar),
            theme_id = coalesce(${themeId}, theme_id)
          where id = ${kidId}
        `;
        break;
      }
      case "add_chore": {
        const { name, amount } = payload;
        await sql`insert into chores (name, amount) values (${name}, ${amount})`;
        break;
      }
      case "delete_chore": {
        await sql`delete from chores where id = ${payload.choreId}`;
        break;
      }
      case "update_chore": {
        const { choreId, name, amount } = payload;
        await sql`update chores set name = ${name}, amount = ${amount} where id = ${choreId}`;
        break;
      }
      case "change_pin": {
        // 舊密碼已經在上面 PARENT_ACTIONS 那關驗過了
        const { newPin } = payload;
        if (!/^\d{4}$/.test(String(newPin || ""))) return res.status(400).json({ error: "家長密碼需為 4 碼數字" });
        await sql`update app_settings set value = ${newPin} where key = 'parent_pin'`;
        break;
      }
      case "set_feature": {
        // 功能開關（顯示／隱藏）。只接受這幾個，不能拿來改密碼之類的設定
        const FEATURES = { spinWheel: "feature_spin_wheel", rewardWheel: "feature_reward_wheel" };
        const key = Object.hasOwn(FEATURES, payload.feature) ? FEATURES[payload.feature] : null;
        if (!key) return res.status(400).json({ error: "沒有這個功能" });
        const value = payload.on ? "on" : "off";
        await sql`
          insert into app_settings (key, value) values (${key}, ${value})
          on conflict (key) do update set value = excluded.value
        `;
        break;
      }
      case "change_site_pin": {
        const { newSitePin } = payload;
        await sql`update app_settings set value = ${newSitePin} where key = 'site_pin'`;
        break;
      }
      case "add_responsibility": {
        const { kidId, name, points } = payload;
        await sql`insert into responsibilities (kid_id, name, points) values (${kidId}, ${name}, ${points})`;
        break;
      }
      case "delete_responsibility": {
        await sql`delete from responsibilities where id = ${payload.responsibilityId}`;
        break;
      }
      case "update_responsibility": {
        const { responsibilityId, name, points } = payload;
        await sql`update responsibilities set name = ${name}, points = ${points} where id = ${responsibilityId}`;
        break;
      }
      case "add_mission": {
        const { kidId, name, amount } = payload;
        await sql`insert into missions (kid_id, name, amount) values (${kidId}, ${name}, ${amount})`;
        break;
      }
      case "approve_mission": {
        const { missionId } = payload;
        const rows = await sql`select * from missions where id = ${missionId}`;
        const m = rows[0];
        if (!m) return res.status(404).json({ error: "找不到這項任務" });

        await sql.transaction([
          sql`
            insert into transactions (kid_id, type, amount, note)
            values (${m.kid_id}, 'income', ${m.amount}, ${"特殊任務：" + m.name})
          `,
          sql`update kids set balance = balance + ${m.amount} where id = ${m.kid_id}`,
          sql`update missions set status = 'done' where id = ${missionId}`,
        ]);
        break;
      }
      case "reject_mission": {
        await sql`update missions set status = 'open' where id = ${payload.missionId}`;
        break;
      }
      case "delete_mission": {
        await sql`delete from missions where id = ${payload.missionId}`;
        break;
      }
      case "update_mission": {
        const { missionId, name, amount } = payload;
        const rows = await sql`
          update missions set name = ${name}, amount = ${amount}
          where id = ${missionId} and status = 'open'
          returning id
        `;
        if (!rows[0]) return res.status(400).json({ error: "任務已送出審核，無法編輯" });
        break;
      }
      case "award_points": {
        const { kidId, delta, reason } = payload;
        await sql.transaction([
          sql`insert into character_point_logs (kid_id, delta, reason) values (${kidId}, ${delta}, ${reason})`,
          sql`update kids set character_points = character_points + ${delta} where id = ${kidId}`,
        ]);
        break;
      }
      case "add_violation": {
        const { kidId, description, moneyDelta = 0, pointsDelta = 0, privilegeNote = null } = payload;
        const queries = [
          sql`
            insert into violations (kid_id, description, money_delta, points_delta, privilege_note)
            values (${kidId}, ${description}, ${moneyDelta}, ${pointsDelta}, ${privilegeNote})
          `,
        ];
        if (moneyDelta) {
          queries.push(sql`
            insert into transactions (kid_id, type, amount, note)
            values (${kidId}, 'penalty', ${Math.abs(moneyDelta)}, ${description})
          `);
          queries.push(sql`update kids set balance = balance + ${moneyDelta} where id = ${kidId}`);
        }
        if (pointsDelta) {
          queries.push(sql`insert into character_point_logs (kid_id, delta, reason) values (${kidId}, ${pointsDelta}, ${description})`);
          queries.push(sql`update kids set character_points = character_points + ${pointsDelta} where id = ${kidId}`);
        }
        await sql.transaction(queries);
        break;
      }
      case "add_allowance_rule": {
        const { kidId, amount, frequency, dayOfWeek = null, dayOfMonth = null } = payload;
        await sql`
          insert into allowance_rules (kid_id, amount, frequency, day_of_week, day_of_month)
          values (${kidId}, ${amount}, ${frequency}, ${dayOfWeek}, ${dayOfMonth})
        `;
        break;
      }
      case "delete_allowance_rule": {
        await sql`delete from allowance_rules where id = ${payload.ruleId}`;
        break;
      }
      case "update_allowance_rule": {
        const { ruleId, amount, frequency, dayOfWeek = null, dayOfMonth = null } = payload;
        await sql`
          update allowance_rules set
            amount = ${amount},
            frequency = ${frequency},
            day_of_week = ${dayOfWeek},
            day_of_month = ${dayOfMonth}
          where id = ${ruleId}
        `;
        break;
      }
      case "add_expense_rule": {
        const { kidId, name, amount, dayOfMonth } = payload;
        await sql`
          insert into expense_rules (kid_id, name, amount, day_of_month)
          values (${kidId}, ${name}, ${amount}, ${dayOfMonth})
        `;
        break;
      }
      case "delete_expense_rule": {
        await sql`delete from expense_rules where id = ${payload.ruleId}`;
        break;
      }
      case "update_expense_rule": {
        const { ruleId, name, amount, dayOfMonth } = payload;
        await sql`update expense_rules set name = ${name}, amount = ${amount}, day_of_month = ${dayOfMonth} where id = ${ruleId}`;
        break;
      }
      case "set_interest_rate": {
        const { kidId, rate } = payload;
        await sql`update kids set interest_rate = ${rate} where id = ${kidId}`;
        break;
      }
      // ------- 挑戰 -------
      case "add_challenge": {
        const { kidId, name, targetCount = 1, rewardMoney = 0, rewardPoints = 0 } = payload;
        await sql`
          insert into challenges (kid_id, name, target_count, reward_money, reward_points)
          values (${kidId}, ${name}, ${targetCount}, ${rewardMoney}, ${rewardPoints})
        `;
        break;
      }
      case "update_challenge": {
        const { challengeId, name, targetCount, rewardMoney = 0, rewardPoints = 0 } = payload;
        await sql`
          update challenges set
            name = ${name},
            target_count = ${targetCount},
            reward_money = ${rewardMoney},
            reward_points = ${rewardPoints}
          where id = ${challengeId} and status = 'open'
        `;
        break;
      }
      case "delete_challenge": {
        await sql`delete from challenges where id = ${payload.challengeId}`;
        break;
      }
      case "tick_challenge": {
        // 完成一次挑戰：次數 +1，累積到目標次數就標記完成並自動發獎勵
        const { challengeId } = payload;
        const rows = await sql`
          update challenges set done_count = done_count + 1
          where id = ${challengeId} and status = 'open' and done_count < target_count
          returning *
        `;
        const c = rows[0];
        if (!c) return res.status(400).json({ error: "挑戰已完成或不存在" });

        if (c.done_count >= c.target_count) {
          const queries = [
            sql`update challenges set status = 'done', completed_at = now() where id = ${challengeId}`,
          ];
          if (Number(c.reward_money) > 0) {
            queries.push(sql`
              insert into transactions (kid_id, type, amount, note)
              values (${c.kid_id}, 'income', ${c.reward_money}, ${"挑戰完成：" + c.name})
            `);
            queries.push(sql`update kids set balance = balance + ${c.reward_money} where id = ${c.kid_id}`);
          }
          if (Number(c.reward_points) > 0) {
            queries.push(sql`
              insert into character_point_logs (kid_id, delta, reason)
              values (${c.kid_id}, ${c.reward_points}, ${"挑戰完成：" + c.name})
            `);
            queries.push(sql`update kids set character_points = character_points + ${c.reward_points} where id = ${c.kid_id}`);
          }
          await sql.transaction(queries);
          return res.status(200).json({ ok: true, completed: true });
        }
        return res.status(200).json({ ok: true, completed: false });
      }
      case "untick_challenge": {
        // 打錯了可以退回一次（已完成的挑戰不能退，避免獎勵要跟著倒扣）
        const rows = await sql`
          update challenges set done_count = done_count - 1
          where id = ${payload.challengeId} and status = 'open' and done_count > 0
          returning id
        `;
        if (!rows[0]) return res.status(400).json({ error: "沒有可以取消的紀錄" });
        break;
      }

      // ------- 每日獎勵轉盤 -------
      case "spin_reward_wheel": {
        const { kidId } = payload;

        // 條件一：今天的責任要全部完成。這裡自己查資料庫確認，
        // 不能只信前端傳來的狀態。
        const progress = await sql`
          select count(r.id) as total, count(rl.id) as done
          from responsibilities r
          left join responsibility_logs rl
            on rl.responsibility_id = r.id and rl.kid_id = ${kidId} and rl.log_date = current_date
          where r.kid_id = ${kidId}
        `;
        const total = Number(progress[0]?.total || 0);
        const done = Number(progress[0]?.done || 0);
        if (total === 0) return res.status(400).json({ error: "還沒有設定今日責任" });
        if (done < total) return res.status(400).json({ error: "今天的責任還沒有全部完成喔" });

        // 條件二：一天只能轉一次
        const already = await sql`select label from reward_spins where kid_id = ${kidId} and spin_date = current_date`;
        if (already[0]) return res.status(400).json({ error: `今天已經轉過了（${already[0].label}）` });

        const win = await drawRewardOption();
        if (!win) return res.status(400).json({ error: "還沒有設定獎勵轉盤的格子" });

        const { queries, issueCoupon } = prizeQueries(kidId, win, { source: "wheel", reasonPrefix: "轉盤獎勵：" });
        await sql.transaction([
          sql`
            insert into reward_spins (kid_id, spin_date, option_id, label)
            values (${kidId}, current_date, ${win.id}, ${win.label})
          `,
          ...queries,
        ]);

        return res.status(200).json({ ok: true, optionId: win.id, label: win.label, emoji: win.emoji || "", coupon: issueCoupon });
      }
      case "spin_reward_wheel_bonus": {
        // 家長加碼：已經在上面驗過家長密碼了，所以不檢查今日責任、也不限一天一次。
        // 不寫進 reward_spins，這樣不會吃掉小孩自己把責任做完換來的那一次。
        const { kidId } = payload;
        const win = await drawRewardOption();
        if (!win) return res.status(400).json({ error: "還沒有設定獎勵轉盤的格子" });

        const { queries, issueCoupon } = prizeQueries(kidId, win, { source: "bonus", reasonPrefix: "加碼轉盤：" });
        if (queries.length) await sql.transaction(queries);

        return res.status(200).json({ ok: true, optionId: win.id, label: win.label, emoji: win.emoji || "", coupon: issueCoupon });
      }
      // ------- 小寵物 -------
      case "claim_pet_gift": {
        // 寵物不會餓了：今天的責任全部做完，寵物就送一個小禮物（從獎勵轉盤的獎品抽，一天一次）
        const { kidId } = payload;
        const petRow = await sql`select * from pets where kid_id = ${kidId}`;
        if (petStage(petRow[0]).stage !== "hatched") return res.status(400).json({ error: "還是一顆蛋，要先孵出來喔" });

        const progress = await sql`
          select count(r.id) as total, count(rl.id) as done
          from responsibilities r
          left join responsibility_logs rl
            on rl.responsibility_id = r.id and rl.kid_id = ${kidId} and rl.log_date = current_date
          where r.kid_id = ${kidId}
        `;
        const total = Number(progress[0]?.total || 0);
        const left = total - Number(progress[0]?.done || 0);
        if (total === 0) return res.status(400).json({ error: "還沒有設定今日責任" });
        if (left > 0) return res.status(400).json({ error: `今天的責任還差 ${left} 件，做完就有禮物喔` });

        // 先用一句有條件的 update「搶」今天的名額，同時按兩下也只會送一次
        const claimed = await sql`
          update pets set last_gift_date = current_date
          where kid_id = ${kidId} and (last_gift_date is null or last_gift_date < current_date)
          returning id
        `;
        if (!claimed[0]) return res.status(400).json({ error: "今天的禮物已經收過了，明天再來喔" });

        let gift;
        const win = await drawRewardOption();
        if (win) {
          const { queries, issueCoupon } = prizeQueries(kidId, win, { source: "pet", reasonPrefix: "寵物驚喜：" });
          await sql.transaction([...queries, sql`update pets set last_gift_label = ${win.label} where kid_id = ${kidId}`]);
          gift = {
            label: win.label,
            emoji: win.emoji || "🎁",
            coupon: issueCoupon,
            points: Number(win.reward_points) || 0,
            money: Number(win.reward_money) || 0,
          };
        } else {
          // 獎勵轉盤還沒設定獎品的話，就送星星
          await sql.transaction([
            sql`insert into character_point_logs (kid_id, delta, reason) values (${kidId}, 2, '寵物驚喜：送你 2 顆星星')`,
            sql`update kids set character_points = character_points + 2 where id = ${kidId}`,
            sql`update pets set last_gift_label = '2 顆星星' where kid_id = ${kidId}`,
          ]);
          gift = { label: "送你 2 顆星星", emoji: "⭐", coupon: false, points: 2, money: 0 };
        }
        return res.status(200).json({ ok: true, gift });
      }
      case "choose_pet": {
        // 選一顆蛋。只有「還沒選」的時候可以選，換寵物要走 reset_pet（要家長密碼）
        const { kidId, species } = payload;
        const info = PET_SPECIES[species];
        if (!info) return res.status(400).json({ error: "沒有這種寵物" });
        await sql`insert into pets (kid_id) values (${kidId}) on conflict (kid_id) do nothing`;
        const rows = await sql`
          update pets set
            species = ${species},
            hatched_at = null,
            -- 名字還是預設名字的話換成這種寵物的預設名字，自己取過的名字就保留
            name = case when name = any(${PET_DEFAULT_NAMES}::text[]) then ${info.defaultName} else name end
          where kid_id = ${kidId} and species is null
          returning id
        `;
        if (!rows[0]) return res.status(400).json({ error: "已經選過蛋了" });
        break;
      }
      case "hatch_pet": {
        // 孵化：從這一刻開始算飽足度，先給牠六分飽
        await sql`
          update pets set hatched_at = now(), fullness = 60, fullness_at = now()
          where kid_id = ${payload.kidId} and species is not null and hatched_at is null
        `;
        break;
      }
      case "reset_pet": {
        // 換寵物：回到選蛋，名字保留（家長密碼已經在上面驗過）
        await sql`update pets set species = null, hatched_at = null where kid_id = ${payload.kidId}`;
        break;
      }
      case "rename_pet": {
        const name = String(payload.name || "").trim().slice(0, 10);
        if (!name) return res.status(400).json({ error: "名字不能空白" });
        await sql`
          insert into pets (kid_id, name) values (${payload.kidId}, ${name})
          on conflict (kid_id) do update set name = excluded.name
        `;
        break;
      }

      case "use_coupon": {
        const rows = await sql`
          update coupons set status = 'used', used_at = now()
          where id = ${payload.couponId} and status = 'unused'
          returning label
        `;
        if (!rows[0]) return res.status(400).json({ error: "這張券已經用過了" });
        break;
      }
      case "delete_coupon": {
        await sql`delete from coupons where id = ${payload.couponId}`;
        break;
      }
      case "add_reward_wheel_option": {
        const { label, rewardPoints = 0, rewardMoney = 0, weight = 1, sortOrder = 0, emoji = "" } = payload;
        await sql`
          insert into reward_wheel_options (label, reward_points, reward_money, weight, sort_order, emoji)
          values (${label}, ${rewardPoints}, ${rewardMoney}, ${Math.max(0.01, Number(weight) || 1)}, ${sortOrder}, ${cleanEmoji(emoji)})
        `;
        break;
      }
      case "update_reward_wheel_option": {
        const { optionId, label, rewardPoints = 0, rewardMoney = 0, weight = 1, emoji = "" } = payload;
        await sql`
          update reward_wheel_options
          set label = ${label},
              reward_points = ${rewardPoints},
              reward_money = ${rewardMoney},
              weight = ${Math.max(0.01, Number(weight) || 1)},
              emoji = ${cleanEmoji(emoji)}
          where id = ${optionId}
        `;
        break;
      }
      case "delete_reward_wheel_option": {
        await sql`delete from reward_wheel_options where id = ${payload.optionId}`;
        break;
      }
      case "reorder_reward_wheel_options": {
        // 前端傳來排好的 id 陣列，依序寫回 sort_order
        const ids = payload.ids || [];
        await sql.transaction(
          ids.map((id, i) => sql`update reward_wheel_options set sort_order = ${i + 1} where id = ${id}`)
        );
        break;
      }

      // ------- 七天寶箱 -------
      case "open_chest": {
        // 連續完成今日責任每 7 天一個寶箱。連續天數在後端自己算，不信前端
        const { kidId } = payload;
        const [resps, logs, opens] = await Promise.all([
          sql`select id from responsibilities where kid_id = ${kidId}`,
          sql`
            select responsibility_id, to_char(log_date, 'YYYY-MM-DD') as log_date
            from responsibility_logs where kid_id = ${kidId} and log_date > current_date - 62
          `,
          sql`select to_char(milestone_date, 'YYYY-MM-DD') as d from chest_opens where kid_id = ${kidId}`,
        ]);
        const todayRow = await sql`select to_char(current_date, 'YYYY-MM-DD') as today`;
        const status = chestStatus({
          responsibilityIds: resps.map((r) => r.id),
          logs,
          openedDates: opens.map((o) => o.d),
          today: todayRow[0].today,
        });
        const milestone = status.available[0];
        if (!milestone) return res.status(400).json({ error: `還沒有寶箱可以開，再連續 ${status.toNext} 天就有了` });

        // 先「搶」這個寶箱，同時按兩下也只會開一次
        const claimed = await sql`
          insert into chest_opens (kid_id, milestone_date) values (${kidId}, ${milestone})
          on conflict (kid_id, milestone_date) do nothing
          returning id
        `;
        if (!claimed[0]) return res.status(400).json({ error: "這個寶箱已經開過了" });

        const prizes = await sql`select * from chest_prizes order by sort_order, created_at`;
        // 家長還沒設定獎品的話，先送 10 顆星星
        const win = prizes.length
          ? prizes[pickWeightedIndex(prizes.map((p) => p.weight ?? 1))]
          : { label: "10 顆星星", emoji: "⭐", reward_points: 10, reward_money: 0 };
        const { queries, issueCoupon } = prizeQueries(kidId, win, { source: "chest", reasonPrefix: "七天寶箱：" });
        await sql.transaction([...queries, sql`update chest_opens set label = ${win.label} where id = ${claimed[0].id}`]);
        return res.status(200).json({
          ok: true,
          prize: {
            label: win.label,
            emoji: win.emoji || "🎁",
            coupon: issueCoupon,
            points: Number(win.reward_points) || 0,
            money: Number(win.reward_money) || 0,
          },
        });
      }
      case "add_chest_prize": {
        const { label, rewardPoints = 0, rewardMoney = 0, weight = 1, sortOrder = 0, emoji = "" } = payload;
        await sql`
          insert into chest_prizes (label, reward_points, reward_money, weight, sort_order, emoji)
          values (${label}, ${rewardPoints}, ${rewardMoney}, ${Math.max(0.01, Number(weight) || 1)}, ${sortOrder}, ${cleanEmoji(emoji)})
        `;
        break;
      }
      case "update_chest_prize": {
        const { optionId, label, rewardPoints = 0, rewardMoney = 0, weight = 1, emoji = "" } = payload;
        await sql`
          update chest_prizes
          set label = ${label},
              reward_points = ${rewardPoints},
              reward_money = ${rewardMoney},
              weight = ${Math.max(0.01, Number(weight) || 1)},
              emoji = ${cleanEmoji(emoji)}
          where id = ${optionId}
        `;
        break;
      }
      case "delete_chest_prize": {
        await sql`delete from chest_prizes where id = ${payload.optionId}`;
        break;
      }
      case "reorder_chest_prizes": {
        const ids = payload.ids || [];
        await sql.transaction(ids.map((id, i) => sql`update chest_prizes set sort_order = ${i + 1} where id = ${id}`));
        break;
      }

      // ------- 小轉盤 -------
      case "add_wheel_option": {
        const { presetId, label, sortOrder = 0, emoji = "" } = payload;
        await sql`
          insert into wheel_options (preset_id, label, sort_order, emoji)
          values (${presetId}, ${label}, ${sortOrder}, ${cleanEmoji(emoji)})
        `;
        break;
      }
      case "add_wheel_preset": {
        const rows = await sql`
          insert into wheel_presets (name, sort_order)
          values (${payload.name}, coalesce((select max(sort_order) + 1 from wheel_presets), 1))
          returning id, name
        `;
        return res.status(200).json({ ok: true, preset: rows[0] });
      }
      case "rename_wheel_preset": {
        await sql`update wheel_presets set name = ${payload.name} where id = ${payload.presetId}`;
        break;
      }
      case "delete_wheel_preset": {
        // 最後一組不給刪，不然畫面上會完全沒有轉盤可以用
        const count = await sql`select count(*)::int as n from wheel_presets`;
        if (count[0].n <= 1) return res.status(400).json({ error: "至少要保留一組轉盤" });
        await sql`delete from wheel_presets where id = ${payload.presetId}`;
        break;
      }
      case "update_wheel_option": {
        await sql`
          update wheel_options
          set label = ${payload.label}, emoji = ${cleanEmoji(payload.emoji)}
          where id = ${payload.optionId}
        `;
        break;
      }
      case "delete_wheel_option": {
        await sql`delete from wheel_options where id = ${payload.optionId}`;
        break;
      }
      case "reorder_wheel_options": {
        const ids = payload.ids || [];
        await sql.transaction(
          ids.map((id, i) => sql`update wheel_options set sort_order = ${i + 1} where id = ${id}`)
        );
        break;
      }

      // ------- 閱讀換快樂時數 -------
      case "log_reading": {
        const { kidId } = payload;
        const minutes = Number(payload.minutes);
        const note = String(payload.note ?? "").trim().slice(0, 60) || null;
        if (!isValidMinutes(minutes)) return res.status(400).json({ error: "閱讀時間不正確" });
        const rows = await sql`select value from app_settings where key = 'happy_rate'`;
        const earned = happyFromReading(minutes, parseHappyRate(rows[0]?.value));
        if (earned < 1) return res.status(400).json({ error: "再多讀一下，還不夠換 1 分鐘" });
        await sql`
          insert into happy_time_logs (kid_id, kind, minutes, happy_delta, note)
          values (${kidId}, 'read', ${minutes}, ${earned}, ${note})
        `;
        return res.status(200).json({ ok: true, earned });
      }
      case "use_happy_time": {
        const { kidId, kind } = payload;
        const minutes = Number(payload.minutes);
        if (!Object.hasOwn(HAPPY_KINDS, kind)) return res.status(400).json({ error: "要選看電視或用手機" });
        if (!isValidMinutes(minutes)) return res.status(400).json({ error: "使用時間不正確" });
        // 先鎖住這個小孩那一列，兩支手機同時按也不會用超過
        const [, inserted] = await sql.transaction([
          sql`select id from kids where id = ${kidId} for update`,
          sql`
            insert into happy_time_logs (kid_id, kind, minutes, happy_delta)
            select ${kidId}::uuid, ${kind}::text, ${minutes}::int, -${minutes}::int
            where (select coalesce(sum(happy_delta), 0) from happy_time_logs where kid_id = ${kidId}::uuid) >= ${minutes}::int
            returning id
          `,
        ]);
        if (!inserted[0]) return res.status(400).json({ error: "快樂時數不夠，再多讀一點書吧" });
        break;
      }
      case "delete_happy_log": {
        // 刪掉閱讀紀錄時，換到的時數如果已經用掉，剩餘會變負的，之後閱讀再補回來
        await sql`delete from happy_time_logs where id = ${payload.logId}`;
        break;
      }
      case "set_happy_rate": {
        const read = Number(payload.read);
        const play = Number(payload.play);
        if (!isValidMinutes(read) || !isValidMinutes(play)) return res.status(400).json({ error: "分鐘數要填 1～240" });
        await sql`
          insert into app_settings (key, value) values ('happy_rate', ${`${read}:${play}`})
          on conflict (key) do update set value = excluded.value
        `;
        break;
      }

      // ------- 手機推播訂閱 -------
      case "save_push_subscription": {
        const { endpoint, p256dh, auth: authKey, label = null } = payload;
        await sql`
          insert into push_subscriptions (endpoint, p256dh, auth, label)
          values (${endpoint}, ${p256dh}, ${authKey}, ${label})
          on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth
        `;
        break;
      }
      case "delete_push_subscription": {
        await sql`delete from push_subscriptions where endpoint = ${payload.endpoint}`;
        break;
      }

      case "add_reward_item": {
        const { name, pointsCost } = payload;
        await sql`insert into reward_items (name, points_cost) values (${name}, ${pointsCost})`;
        break;
      }
      case "delete_reward_item": {
        await sql`delete from reward_items where id = ${payload.rewardItemId}`;
        break;
      }
      case "update_reward_item": {
        const { rewardItemId, name, pointsCost } = payload;
        await sql`update reward_items set name = ${name}, points_cost = ${pointsCost} where id = ${rewardItemId}`;
        break;
      }
      default:
        return res.status(400).json({ error: "未知的 action" });
    }

    res.status(200).json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "操作失敗" });
  }
}
