import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL);

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { kidId, sitePin, group } = req.query;
  // 最多一次拿 2000 筆；沒帶或亂帶就用 50
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 2000);
  if (!kidId) return res.status(400).json({ error: "缺少 kidId" });

  try {
    const siteRows = await sql`select value from app_settings where key = 'site_pin'`;
    if (siteRows[0]?.value !== sitePin) {
      return res.status(401).json({ error: "網站密碼錯誤" });
    }

    // 只看某一類（記帳頁用）：各類分開抓，收入支出才不會被每天的星星紀錄擠掉。
    // 多拿一筆，用來判斷還有沒有更早的
    if (group) {
      let rows;
      if (group === "points") {
        rows = await sql`
          select id, 'points' as kind,
            case when delta >= 0 then 'point_gain' else 'point_loss' end as type,
            abs(delta) as amount, reason as note, created_at
          from character_point_logs
          where kid_id = ${kidId}
          order by created_at desc, id
          limit ${limit + 1}
        `;
      } else if (group === "income" || group === "expense") {
        rows = await sql`
          select id, 'money' as kind, type, amount, note, created_at
          from transactions
          where kid_id = ${kidId} and (type = 'income') = ${group === "income"}
          order by created_at desc, id
          limit ${limit + 1}
        `;
      } else {
        return res.status(400).json({ error: "沒有這個類別" });
      }
      return res.status(200).json({ transactions: rows.slice(0, limit), hasMore: rows.length > limit });
    }

    // 「最近紀錄」把金錢異動（transactions）跟責任值異動（character_point_logs，
    // 包含加減分、生活責任打卡/取消、責任值兌換）合併成同一份時間軸。
    const transactions = await sql`
      select id, 'money' as kind, type, amount, note, created_at
      from transactions
      where kid_id = ${kidId}
      union all
      select id, 'points' as kind,
        case when delta >= 0 then 'point_gain' else 'point_loss' end as type,
        abs(delta) as amount, reason as note, created_at
      from character_point_logs
      where kid_id = ${kidId}
      order by created_at desc
      limit ${limit}
    `;
    res.status(200).json({ transactions });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "資料讀取失敗" });
  }
}
