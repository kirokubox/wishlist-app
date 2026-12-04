import { DATA_KEY, DATA_VERSION, PRE_V5_BACKUP_PREFIX, formatYenInput, parseDecimalInput, parseIntInput, parseYenInput, today } from "../src/helpers.js";
import { applyImportPreview, buildDataPreview, buildImportPreview, photoIdsToAdd } from "../src/importPreview.js";
import { detachRefill, groupByKind, hasLeftover, leftoverFrom, ownedKindCounts, purchasePriceAfterCandidateChange, releasedByReason, sameKindOwned, satisfactionTrend, shouldAskLeftover, sizeText, tileLabel, unreferencedPhotoIds } from "../src/ownedLogic.js";
import { loadData, normalizeOwnedItem, parseStoredData, splitRefillName } from "../src/storage.js";
import type { OwnedItem, WishlistData, WishlistTheme } from "../src/types.js";

// 架空データだけで確かめる（v1.0.0 持ち物・照らし合わせ・余り・集計）

function equal(actual: unknown, expected: unknown, name: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${name}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
}

// ---------- 補充の名前の分け方 ----------
equal(purchasePriceAfterCandidateChange({ price: "8000", priceAuto: true }, { price: 9500 }), { price: "9500", priceAuto: true }, "候補を変えると自動入力の価格が変わる");
equal(purchasePriceAfterCandidateChange({ price: "8100", priceAuto: false }, { price: 9500 }), { price: "8100", priceAuto: false }, "手入力の価格は上書きしない");
equal(purchasePriceAfterCandidateChange({ price: "8000", priceAuto: true }, { price: null }), { price: "", priceAuto: false }, "値段なしの候補で自動入力を消す");
equal(purchasePriceAfterCandidateChange({ price: "8000", priceAuto: true }, null), { price: "", priceAuto: false }, "候補以外なら自動入力を消す");
equal(purchasePriceAfterCandidateChange({ price: "", priceAuto: false }, { price: 1200 }), { price: "1200", priceAuto: true }, "空欄なら候補の価格を入れる");
equal(tileLabel("架空の帽子"), "架空の帽子", "短い名前はそのまま");
equal(tileLabel("架空ブランド ウールカーディガン ベージュM"), "架空ブランド ウール…ベージュM", "長い名前は末尾を残す");
equal(["ベージュM", "グレーL", "紺M"].map((v) => tileLabel(`架空ブランド ウールカーディガン ${v}`)), ["架空ブランド ウール…ベージュM", "架空ブランド ウール… グレーL", "架空ブランド ウール…ガン 紺M"], "色違いを見分けられる");
equal(tileLabel("架空🌟ブランドの長い商品名グレーL", 10).endsWith("グレーL"), true, "絵文字を壊さず末尾を残す");
equal(splitRefillName("シャンプー：テスト商品A"), { purpose: "シャンプー", productName: "テスト商品A" }, "「：」で用途と商品名に分ける");
equal(splitRefillName("歯ブラシ：商品名未確認"), { purpose: "歯ブラシ", productName: "" }, "商品名未確認は空にする");
equal(splitRefillName("洗剤"), { purpose: "洗剤", productName: "" }, "「：」が無ければ用途だけ");
equal(splitRefillName(" 化粧水 ： 商品B：詰め替え "), { purpose: "化粧水", productName: "商品B：詰め替え" }, "「：」が2つなら最初で分ける");

// ---------- v4 → v5 の移し替え ----------
const v4Theme = {
  id: "t-bought", title: "架空のスニーカー", category: "服", status: "買った", releaseDate: "", reason: "", memo: "",
  purchasedDate: "2026-10-01", purchasedPrice: 8000, purchaseNote: "歩きやすい", purchasedCandidateId: "c1", satisfaction: 4,
  candidates: [{ id: "c1", shop: "架空の店", price: 8000, memo: "", photos: { tag: "p-tag", overall: "p-overall", fitting: null }, createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z" }],
  createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-10-01T00:00:00.000Z",
};
const v4 = {
  version: 4,
  themes: [v4Theme, { ...v4Theme, id: "t-wish", title: "架空のコート", status: "未購入", candidates: [] }],
  refillItems: [
    { id: "r1", name: "シャンプー：テスト商品A", intervalMonths: 3, purchases: ["2026-11-01"], resurfacedAt: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
    { id: "r2", name: "歯ブラシ：商品名未確認", intervalMonths: 2, purchases: [], resurfacedAt: null, createdAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z" },
  ],
};
const migrated = parseStoredData(v4)!;
equal(migrated.refillItems.map((r) => [r.purpose, r.productName]), [["シャンプー", "テスト商品A"], ["歯ブラシ", ""]], "補充の名前を分けて移す");
equal(migrated.ownedItems.length, 1, "買ったテーマから持ち物が1件できる");
const fromBought = migrated.ownedItems[0];
equal([fromBought.id, fromBought.name, fromBought.category, fromBought.photoId, fromBought.price, fromBought.purchasedDate, fromBought.shop, fromBought.satisfaction, fromBought.purchaseNote, fromBought.themeId, fromBought.candidateId, fromBought.status],
  ["owned-t-bought", "架空のスニーカー", "服", "p-overall", 8000, "2026-10-01", "架空の店", 4, "歩きやすい", "t-bought", "c1", "持ってる"], "買ったテーマの内容が持ち物に入る（写真は全体を優先）");
equal(migrated.themes.find((t) => t.id === "t-bought")?.status, "買った", "テーマは買ったのまま残す");
equal(migrated.themes.every((t) => t.kind === ""), true, "テーマの種類は空で始まる");
const again = parseStoredData({ ...migrated, version: DATA_VERSION })!;
equal(again.ownedItems.length, 1, "v5のデータでは持ち物を作り直さない");
const v4WithOwned = parseStoredData({ ...v4, ownedItems: [fromBought] })!;
equal(v4WithOwned.ownedItems.length, 1, "同じテーマの持ち物が既にあれば作らない");

// pre-v5 の退避は1回だけ（localStorage を架空のものに差し替える）
{
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  const raw = JSON.stringify(v4);
  store.set(DATA_KEY, raw);
  const first = loadData();
  const backupKey = `${PRE_V5_BACKUP_PREFIX}${today().replaceAll("-", "")}`;
  equal(store.get(backupKey), raw, "v4の生データをpre-v5キーへ退避する");
  equal(first.data.ownedItems.length, 1, "読み込み時に移し替える");
  store.set(DATA_KEY, JSON.stringify({ ...v4, themes: [] }));
  loadData();
  equal(store.get(backupKey), raw, "退避は1回だけ（2回目は上書きしない）");
  store.set(DATA_KEY, JSON.stringify({ version: DATA_VERSION, ...first.data }));
  const keysBefore = store.size;
  equal(loadData().data.ownedItems.length, 1, "v5はそのまま読む");
  equal(store.size, keysBefore, "v5では退避しない");
}

// ---------- 持ち物の正規化 ----------
equal(normalizeOwnedItem({ id: "x" }), null, "名前の無い持ち物は捨てる");
{
  const o = normalizeOwnedItem({ id: "o1", name: " 白シャツ ", category: "変な分類", color: "金", status: "なくした", releaseReason: "盗まれた", tags: ["綿", "綿", " ", 3], price: -5, size: { width: 120, depth: "x", height: null } })!;
  equal([o.name, o.category, o.color, o.status, o.releaseReason, o.tags, o.price, o.size], ["白シャツ", "その他", null, "持ってる", null, ["綿"], null, { width: 120, depth: null, height: null }], "一覧外の値と欠けた項目を既定に寄せる");
}

// ---------- 写真の参照 ----------
const owned = (patch: Partial<OwnedItem>): OwnedItem => normalizeOwnedItem({ id: "o", name: "架空", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", ...patch })!;
{
  const after = { themes: [] as WishlistTheme[], ownedItems: [owned({ id: "o1", photoId: "p-overall" })] };
  equal(unreferencedPhotoIds(["p-tag", "p-overall", null, "p-tag"], after), ["p-tag"], "持ち物が使っている写真は消さない");
  equal(unreferencedPhotoIds(["p-overall"], { themes: [], ownedItems: [] }), ["p-overall"], "どこからも参照されなければ消す");
  equal(unreferencedPhotoIds(["p-tag"], { themes: migrated.themes, ownedItems: [] }), [], "候補が使っている写真は消さない");
}

// ---------- 追加読み込みの差分 ----------
{
  const existing: WishlistData = migrated;
  const incoming: WishlistData = {
    themes: [],
    refillItems: [],
    ownedItems: [
      fromBought, // id が同じ → 飛ばす
      { ...owned({ id: "new-1", name: "架空のニット", photoId: "p-new" }) },
      { ...owned({ id: "other-id", name: fromBought.name }), createdAt: fromBought.createdAt }, // 名前＋作成日時が同じ → 飛ばす
      { ...owned({ id: "new-2", name: "架空の棚", photoId: "p-overall" }) }, // 写真は端末に既にある
    ],
  };
  const preview = buildDataPreview(incoming, existing);
  equal(preview.newOwned.map((o) => o.id), ["new-1", "new-2"], "持ち物の重複を飛ばす");
  equal(preview.duplicateOwnedCount, 2, "飛ばした持ち物の数");
  equal(photoIdsToAdd(preview, new Set(["p-overall"])), ["p-new"], "端末に無い写真だけを入れる（既存は上書きしない）");
  const applied = applyImportPreview(existing, preview, "2026-12-03T00:00:00.000Z");
  equal(applied.ownedItems.length, 3, "新しい持ち物だけ足す");
  const jsonPreview = buildImportPreview(JSON.stringify({ version: DATA_VERSION, ...incoming }), existing);
  equal([jsonPreview.valid, jsonPreview.newOwned.length], [true, 2], "JSONの追加読み込みも持ち物を読める");
  equal(buildImportPreview("{\"foo\":1}", existing).errors, ["かいもの帳のバックアップではありません"], "違うファイルは新しい名前で断る");
}

// ---------- 照らし合わせ ----------
{
  const items = [
    owned({ id: "a", category: "服", kind: "トップス", status: "持ってる", createdAt: "2026-01-01T00:00:00.000Z" }),
    owned({ id: "b", category: "服", kind: "トップス", status: "手放した" }),
    owned({ id: "c", category: "服", kind: "ボトムス" }),
    owned({ id: "d", category: "趣味", kind: "トップス" }),
    owned({ id: "e", category: "服", kind: "トップス", createdAt: "2026-03-01T00:00:00.000Z" }),
  ];
  equal(sameKindOwned(items, "服", "トップス").map((o) => o.id), ["e", "a"], "同じカテゴリ・種類・持ってるだけ（新しい順）");
  equal(sameKindOwned(items, "服", ""), [], "種類が空のテーマには出さない");
  equal(groupByKind([owned({ id: "1", category: "服", kind: "" }), owned({ id: "2", category: "服", kind: "靴" }), owned({ id: "3", category: "服", kind: "トップス" })], "服").map((g) => g.kind), ["トップス", "靴", ""], "種類の見出しは一覧の順、種類なしは最後");
  equal(sizeText({ width: 120, depth: 38, height: null }), "幅120 × 奥行38 cm", "大きさは入っているものだけ");
  equal(sizeText({ width: null, depth: null, height: null }), "", "大きさが無ければ出さない");
}

// ---------- 余り ----------
equal(shouldAskLeftover("テスト商品A", "テスト商品B"), true, "商品名を変えたら聞く");
equal(shouldAskLeftover("テスト商品A", " テスト商品A "), false, "同じ商品名なら聞かない");
equal(shouldAskLeftover("", "テスト商品B"), false, "前の商品名が空なら聞かない");
{
  const left = leftoverFrom({ id: "r1" }, " テスト商品A ", "シャンプー・ボディ", "2026-12-03T00:00:00.000Z", "l1");
  equal([left.name, left.category, left.kind, left.status, left.refillId], ["テスト商品A", "日用品", "シャンプー・ボディ", "余り", "r1"], "余りの持ち物");
  equal(hasLeftover([left], "r1"), true, "余りあり");
  equal(hasLeftover([{ ...left, status: "持ってる" }], "r1"), false, "余り以外は数えない");
  const detached = detachRefill([left, owned({ id: "z", refillId: "r2" })], "r1", "2026-12-04T00:00:00.000Z");
  equal(detached.map((o) => o.refillId), [null, "r2"], "補充を消したら余りの refillId だけ空にする");
}

// ---------- 集計 ----------
{
  const items = [
    owned({ id: "1", category: "服", kind: "トップス", satisfaction: 5 }),
    owned({ id: "2", category: "服", kind: "トップス", satisfaction: 3 }),
    owned({ id: "3", category: "服", kind: "靴", satisfaction: 4 }),
    owned({ id: "4", category: "家電", kind: "キッチン家電", satisfaction: 1 }),
    owned({ id: "5", category: "服", kind: "トップス", status: "手放した", releasedDate: "2026-05-01", releaseReason: "売った" }),
    owned({ id: "6", category: "服", kind: "靴", status: "手放した", releasedDate: "2026-06-01" }),
    owned({ id: "7", category: "服", kind: "靴", status: "手放した", releasedDate: "2025-06-01", releaseReason: "捨てた" }),
  ];
  equal(ownedKindCounts(items).map((k) => [k.kind, k.count]), [["トップス", 2], ["靴", 1], ["キッチン家電", 1]], "持ってるを種類ごとに数える");
  const trend = satisfactionTrend(items);
  equal([trend.total, trend.counts.get(5), trend.byCategory], [4, 1, [{ category: "服", average: 4, count: 3 }]], "満足度の傾向（平均は3件以上のカテゴリだけ）");
  equal(releasedByReason(items, 2026).map((g) => [g.reason, g.items.length]), [["売った", 1], ["理由なし", 1]], "その年の理由別");
}

console.log("owned tests: ok");

// ---------- v1.0.1 数字の欄の読み取り ----------
equal(parseYenInput("１２，３４５円"), "12345", "円：全角数字も読み、数字以外は捨てる");
equal(parseYenInput("0012"), "12", "円：先頭の0は消す");
equal(parseYenInput("abc"), "", "円：数字が無ければ空");
equal(parseYenInput("９９９９９９９９９９"), "99999999", "円：上限で止める");
equal(formatYenInput("1234567"), "1,234,567", "円：3桁区切りで表示");
equal(formatYenInput(""), "", "円：空は空のまま");
equal(Number(parseYenInput("８，０００")), 8000, "円：保存される値は数値");
equal(parseIntInput("１２ヶ月"), "12", "月数：全角も読む");
equal(parseIntInput("123"), "12", "月数：2桁まで");
equal(parseDecimalInput("１２．５cm"), "12.5", "大きさ：全角の小数点も読む");
equal(parseDecimalInput("1.2.3"), "1.23", "大きさ：小数点は1つだけ");
equal(parseDecimalInput("12."), "12.", "大きさ：入力途中の小数点は残す");
