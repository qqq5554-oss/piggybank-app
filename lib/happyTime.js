// 閱讀換「快樂時數」（看電視、用手機的時間）的規則，前後端共用。
// 換算比例由家長設定：讀 read 分鐘 → 換 play 分鐘。
export const HAPPY_DEFAULT_RATE = { read: 30, play: 30 };
export const HAPPY_MAX_MINUTES = 240; // 一次最多記／用這麼多，擋掉手滑多打一個 0

export const isValidMinutes = (n) => Number.isInteger(n) && n >= 1 && n <= HAPPY_MAX_MINUTES;

// 讀了幾分鐘可以換幾分鐘，不滿一分鐘的捨去
export const happyFromReading = (minutes, rate) => Math.floor((minutes * rate.play) / rate.read);

// app_settings 存成 "30:15" 這種文字；沒設定或格式不對就用預設
export function parseHappyRate(value) {
  const [read, play] = String(value ?? "").split(":").map(Number);
  return isValidMinutes(read) && isValidMinutes(play) ? { read, play } : HAPPY_DEFAULT_RATE;
}

export const HAPPY_KINDS = {
  tv: { emoji: "📺", label: "看電視" },
  phone: { emoji: "📱", label: "用手機" },
};
