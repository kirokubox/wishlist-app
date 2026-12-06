import type { CandidatePhotos, Category, ItemColor, OwnedStatus, PhotoSlot, RefillItem, ReleaseReason, Satisfaction, ThemeStatus } from "./types.js";

// ---------- 定数・小道具 ----------

export const DATA_KEY = "yuki-wishlist-data";
export const APP_VERSION = "1.1.3";
export const VIEW_KEY = "yuki-wishlist-active-view";
// 初回だけ見せる説明を閉じたかどうか（画面の表示状態だけ。記録データとは別）
export const HINTS_DISMISSED_KEY = "yuki-wishlist-hints-dismissed";
export const PRE_V4_BACKUP_PREFIX = "yuki-wishlist-data-backup-pre-v4-";
export const PRE_V5_BACKUP_PREFIX = "yuki-wishlist-data-backup-pre-v5-";
export const DATA_VERSION = 5;
export const APP_NAME = "かいもの帳";
export const CORRUPT_DATA_BACKUP_PREFIX = "yuki-wishlist-data-backup-unreadable-";
export const categories: Category[] = ["服", "家電", "ガジェット", "日用品", "家具・インテリア", "趣味", "美容・身だしなみ", "その他"];
// 種類（v1.0.0）。どのカテゴリでも任意。一覧に無い種類も入れられる（読み込んだデータの一覧外の種類も消さない）
export const KINDS: Record<Category, string[]> = {
  "服": ["トップス", "パンツ", "アウター", "セットアップ", "下着・靴下", "ルームウェア", "靴", "バッグ", "小物"],
  "家具・インテリア": ["収納", "机・椅子", "ソファ", "寝具", "照明", "ラグ・カーテン", "飾り・雑貨"],
  "家電": ["キッチン家電", "生活家電", "季節家電", "映像・音響"],
  "ガジェット": ["スマホ・タブレット", "PC・周辺機器", "イヤホン・オーディオ", "充電・ケーブル", "ゲーム機"],
  "美容・身だしなみ": ["美容家電", "香水", "スタイリング剤"],
  "日用品": ["スキンケア", "ヘアケア", "オーラルケア", "洗濯", "掃除", "サプリ・薬", "その他消耗品"],
  "趣味": ["推しグッズ", "カメラ", "スポーツ・アウトドア"],
  "その他": ["文房具", "工具", "防災用品"],
};
export const KIND_EXAMPLES: Record<string, string> = {
  "小物": "帽子・ベルト・マフラー・アクセ",
  "美容家電": "シェーバー・ドライヤーなど",
  "推しグッズ": "LIVEグッズ・アクスタなど",
};
/** 種類の並び（1-2の一覧の順。一覧に無い種類は後ろに名前順、種類なしは最後） */
export const kindOrder = (category: Category | null, kind: string) => {
  if (!kind) return 10_000;
  const lists = category ? [KINDS[category]] : Object.values(KINDS);
  let offset = 0;
  for (const list of lists) {
    const i = list.indexOf(kind);
    if (i >= 0) return offset + i;
    offset += list.length;
  }
  return 5_000;
};
export const COLORS: { name: ItemColor; hex: string | null }[] = [
  { name: "黒", hex: "#222222" }, { name: "白", hex: "#ffffff" }, { name: "グレー", hex: "#9aa0a6" }, { name: "ベージュ", hex: "#d9c6a5" },
  { name: "茶", hex: "#7b5236" }, { name: "紺", hex: "#1f2f57" }, { name: "青", hex: "#3b78c4" }, { name: "緑", hex: "#4a8a55" },
  { name: "黄", hex: "#e8c63c" }, { name: "赤", hex: "#c8423a" }, { name: "ピンク", hex: "#e8a0b4" }, { name: "紫", hex: "#7d5aa6" },
  { name: "その他", hex: null },
];
export const colorNames = COLORS.map((c) => c.name);
export const OWNED_STATUSES: OwnedStatus[] = ["持ってる", "余り", "手放した"];
export const ownedStatusLabel = (status: OwnedStatus) => status === "持ってる" ? "所持" : status === "手放した" ? "手放し" : "余り";
export const themeStatusLabel = (status: ThemeStatus) => status === "買った" ? "購入" : status === "やめた" ? "見送り" : "未購入";
export const RELEASE_REASONS: ReleaseReason[] = ["売った", "捨てた", "譲った", "実家に置いた"];
/** 型番・保証期限を出すカテゴリ */
export const showsModel = (category: Category) => category === "家電" || category === "ガジェット" || category === "美容・身だしなみ";
/** 大きさ（幅・奥行・高さ）を出すカテゴリ */
export const showsSize = (category: Category) => category === "家具・インテリア" || category === "家電";
/** 補充の表示名：「用途：商品名」（商品名が空なら用途だけ） */
export const refillName = (item: Pick<RefillItem, "purpose" | "productName">) => (item.productName ? `${item.purpose}：${item.productName}` : item.purpose);
export const sats: Satisfaction[] = [5, 4, 3, 2, 1];
export const satLabels: Record<Satisfaction, string> = { 5: "かなり満足", 4: "よかった", 3: "普通", 2: "微妙", 1: "後悔" };
export const DEFAULT_INTERVAL_MONTHS = 3;
export const photoSlots: { key: PhotoSlot; label: string }[] = [
  { key: "tag", label: "値札" },
  { key: "overall", label: "全体" },
  { key: "fitting", label: "試着" },
];
export const emptyPhotos = (): CandidatePhotos => ({ tag: null, overall: null, fitting: null });
export const photoIdList = (photos: CandidatePhotos) => photoSlots.map((s) => photos[s.key]).filter(Boolean) as string[];
export const mainPhotoId = (photos: CandidatePhotos) => photos.overall ?? photos.tag ?? photos.fitting;

export const now = () => new Date().toISOString();
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const makeId = () => `${Date.now().toString(36)}-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
export const str = (v: unknown) => (typeof v === "string" ? v : "");
export const normalizeThemeStatus = (value: unknown): ThemeStatus => value === "買った" ? "買った" : value === "やめた" ? "やめた" : "未購入";
export const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T) => (list.includes(v as T) ? (v as T) : fallback);
export const fmtPrice = (v: number | null) => (v === null ? "" : `${v.toLocaleString("ja-JP")}円`);
export const fmtDate = (v: string) => (v ? v.slice(0, 10) : "");
// 画面に出す日付。`2026-10-12` の形は画面に出さない（書き出しファイルは従来どおり fmtDate を使う）
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const dateParts = (v: string) => {
  // 時刻つきの値（登録日時など）は世界標準時で保存されているので、端末の日付へ直してから使う。
  // そのまま先頭10文字を切ると、日本時間の0〜9時は前の日として表示されてしまう
  const stamp = v.includes("T") ? new Date(v) : null;
  const [year, month, day] = stamp && !Number.isNaN(stamp.getTime())
    ? [stamp.getFullYear(), stamp.getMonth() + 1, stamp.getDate()]
    : v.slice(0, 10).split("-").map(Number);
  return year && month && day ? { year, month, day, weekday: WEEKDAYS[new Date(year, month - 1, day).getDay()] } : null;
};
// 10月12日（月）。今年以外は年を付ける
export const dateLabel = (v: string) => {
  const p = dateParts(v);
  if (!p) return "";
  const base = `${p.month}月${p.day}日（${p.weekday}）`;
  return p.year === new Date().getFullYear() ? base : `${p.year}年${base}`;
};
// 狭い場所用の 10/12(月)。今年以外は年を付ける
export const dateShort = (v: string) => {
  const p = dateParts(v);
  if (!p) return "";
  const base = `${p.month}/${p.day}(${p.weekday})`;
  return p.year === new Date().getFullYear() ? base : `${p.year}/${base}`;
};
export const releaseDateLabel = (releaseDate: string) => releaseDate ? (releaseDate < today() ? `発売 ${dateLabel(releaseDate)}` : `${dateLabel(releaseDate)}発売`) : "";
export const addMonths = (dateStr: string, months: number) => {
  const d = new Date(`${dateStr.slice(0, 10)}T12:00:00`);
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const lastPurchase = (item: RefillItem) => item.purchases[0] ?? "";
export const nextShowDate = (item: RefillItem) => (lastPurchase(item) ? addMonths(lastPurchase(item), item.intervalMonths) : "");
export const isRefillVisible = (item: RefillItem) => {
  const last = lastPurchase(item);
  if (!last) return true;
  // resurfacedAt はローカル日付（YYYY-MM-DD）。UTCのISO文字列と混ぜると深夜帯に日付がずれるため、日付部分だけで比較する
  if (item.resurfacedAt && item.resurfacedAt.slice(0, 10) >= last) return true;
  return today() >= nextShowDate(item);
};

// ---------- 数字の欄の読み取り（v1.0.1。コンテンツ棚 v1.5.0 の円の欄と同じ振る舞い） ----------

const toHalfWidth = (s: string) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/** 円の欄：全角数字も読み、数字以外は捨てる。空は ""。9,999万円台で頭打ち。先頭の0は消す */
export function parseYenInput(raw: string): string {
  const digits = toHalfWidth(raw).replace(/[^0-9]/g, "");
  return digits === "" ? "" : String(Math.min(Number(digits), 99_999_999));
}

/** 円の欄の表示：3桁区切り（保存される値は数字だけの文字列のまま） */
export function formatYenInput(draft: string): string {
  return draft === "" ? "" : Number(draft).toLocaleString("ja-JP");
}

/** 月数の欄：全角数字も読み、数字だけ（2桁まで） */
export function parseIntInput(raw: string): string {
  return toHalfWidth(raw).replace(/[^0-9]/g, "").slice(0, 2);
}

/** 大きさ（cm）の欄：全角数字・全角のピリオドも読み、数字と小数点1つだけ残す */
export function parseDecimalInput(raw: string): string {
  const t = toHalfWidth(raw).replace(/[．。]/g, ".").replace(/[^0-9.]/g, "");
  const i = t.indexOf(".");
  const joined = i < 0 ? t : t.slice(0, i + 1) + t.slice(i + 1).replace(/\./g, "");
  return joined.slice(0, 8);
}
