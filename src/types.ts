// ---------- 型 ----------
import type { CandidatePriceRecord } from "./priceHistory.js";

export type Category = "服" | "家電" | "ガジェット" | "日用品" | "家具・インテリア" | "趣味" | "美容・身だしなみ" | "その他";
export type ThemeStatus = "未購入" | "買った" | "やめた";
export type Satisfaction = 1 | 2 | 3 | 4 | 5;
// 下タブ：ほしいもの（search）・持ち物（owned）・補充（refill）・集計（summary）。設定は右上の歯車（v1.0.0）
export type ActiveView = "search" | "owned" | "refill" | "summary" | "settings";

// 候補写真は「値札・全体・試着」のラベル付き3スロット（各1枚・すべて任意）
export type PhotoSlot = "tag" | "overall" | "fitting";
export type CandidatePhotos = Record<PhotoSlot, string | null>;

export type WishlistCandidate = {
  id: string;
  shop: string;
  price: number | null;
  priceHistory: CandidatePriceRecord[];
  memo: string;
  photos: CandidatePhotos;
  createdAt: string;
  updatedAt: string;
};

// テーマの status「買った」は、v1.0.0から「買ってテーマを終えた」の意味。買った記録は持ち物（OwnedItem）側に持つ
export type WishlistTheme = {
  id: string;
  title: string;
  category: Category;
  kind: string; // 種類（任意。v1.0.0）
  status: ThemeStatus;
  releaseDate: string;
  reason: string;
  memo: string;
  purchasedDate: string;
  purchasedPrice: number | null;
  purchaseNote: string;
  purchasedCandidateId: string;
  satisfaction: Satisfaction | null;
  candidates: WishlistCandidate[];
  createdAt: string;
  updatedAt: string;
};

// 補充リストはテーマとは別物。買っても「完了」に移さず、一定期間たったら再表示する。
// v1.0.0：name を用途（purpose）と今使っている商品名（productName）に分けた。商品名を変えても購入履歴は続く
export type RefillItem = {
  id: string;
  purpose: string;
  productName: string;
  intervalMonths: number;
  purchases: string[]; // YYYY-MM-DD、新しい順
  resurfacedAt: string | null; // 「今すぐ表示」で手動再表示したローカル日付（YYYY-MM-DD）。購入日と同じ形式で比較する
  createdAt: string;
  updatedAt: string;
};

// ---------- 持ち物（v1.0.0）：1件＝物1つ ----------
export type ItemColor = "黒" | "白" | "グレー" | "ベージュ" | "茶" | "紺" | "青" | "緑" | "黄" | "赤" | "ピンク" | "紫" | "その他";
export type OwnedStatus = "持ってる" | "余り" | "手放した";
export type ReleaseReason = "売った" | "捨てた" | "譲った" | "実家に置いた";
export type ItemSize = { width: number | null; depth: number | null; height: number | null };

export type OwnedItem = {
  id: string;
  name: string;
  category: Category;
  kind: string;
  color: ItemColor | null;
  tags: string[];
  photoId: string | null; // 代表写真1枚
  status: OwnedStatus;
  price: number | null;
  purchasedDate: string;
  shop: string;
  satisfaction: Satisfaction | null;
  purchaseNote: string;
  modelNumber: string;
  warrantyUntil: string;
  size: ItemSize;
  releasedDate: string;
  releaseReason: ReleaseReason | null;
  refillId: string | null; // 余りのとき、どの補充の用途の余りか
  themeId: string | null; // ほしいものから買ったとき、元のテーマ
  candidateId: string | null;
  memo: string;
  createdAt: string;
  updatedAt: string;
};

export type WishlistData = { themes: WishlistTheme[]; refillItems: RefillItem[]; ownedItems: OwnedItem[] };
