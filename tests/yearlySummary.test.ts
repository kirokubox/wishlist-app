import { purchaseYears, refillInterval, refillIntervalLabel, yearlySummary } from "../src/yearlySummary.js";
import type { OwnedItem, RefillItem, WishlistTheme } from "../src/types.js";

function equal(actual: unknown, expected: unknown, name: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${name}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
}

// v1.0.0：年の集計は持ち物の買った日・価格で数える。購入までの日数はテーマから買った持ち物だけ
const theme = (id: string, createdAt: string): WishlistTheme => ({
  id, title: id, category: "趣味", kind: "", status: "買った", purchasedDate: "", purchasedPrice: null,
  satisfaction: null, createdAt, updatedAt: createdAt, releaseDate: "", reason: "", memo: "", purchaseNote: "", purchasedCandidateId: "", candidates: [],
});
const owned = (id: string, date: string, price: number | null, themeId: string | null): OwnedItem => ({
  id, name: id, category: "趣味", kind: "", color: null, tags: [], photoId: null, status: "持ってる", price, purchasedDate: date, shop: "",
  satisfaction: 5, purchaseNote: "", modelNumber: "", warrantyUntil: "", size: { width: null, depth: null, height: null }, releasedDate: "", releaseReason: null,
  refillId: null, themeId, candidateId: null, memo: "", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
});
const themes = [theme("A", "2026-01-01T12:00:00Z"), theme("B", "2026-12-02T12:00:00Z"), theme("old", "2025-12-01T12:00:00Z")];
const items = [owned("A", "2026-01-11", 1000, "A"), owned("B", "2026-12-22", null, "B"), owned("old", "2025-12-31", 500, "old"), owned("手入力", "2026-05-01", 300, null), owned("日付なし", "", 100, null)];
const refill = { id: "r", purpose: "洗剤", productName: "", purchases: ["2026-04-01", "2026-01-01"], intervalMonths: 3 } as RefillItem;
equal(purchaseYears(items), [2025, 2026], "買った日の暦年だけを表示");
const summary = yearlySummary(items, themes, 2026);
equal([summary.count, summary.totalPrice, summary.missingPrices, summary.medianDays, summary.longest?.title], [3, 1300, 1, 15, "B"], "年の金額と購入までの日数（テーマの無い持ち物は日数に入れない）");
equal(summary.categoryTotals, [["趣味", 1300]], "分類ごとの額");
equal(refillInterval(refill), { averageDays: 90, count: 2 }, "補充の実際の購入間隔（すべての購入から）");
equal(refillIntervalLabel(refill), "実際 約3.0か月", "補充の間隔の表示");
equal(refillInterval({ ...refill, purchases: ["2026-04-01"] }), null, "1回だけなら出さない");
equal(refillInterval({ ...refill, purchases: ["2026-04-01", "2026-04-01"] }), null, "同じ日の重複は1回として数える");
console.log("yearlySummary tests: ok");
