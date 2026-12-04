import { kindOrder, photoIdList, sats } from "./helpers.js";
import type { Category, OwnedItem, ReleaseReason, RefillItem, Satisfaction, WishlistData } from "./types.js";

export function purchasePriceAfterCandidateChange(prev: { price: string; priceAuto: boolean }, candidate: { price: number | null } | null) {
  if (!prev.priceAuto && prev.price !== "") return prev;
  return { price: candidate?.price == null ? "" : String(candidate.price), priceAuto: candidate?.price != null };
}

export function tileLabel(name: string, max = 16): string {
  const chars = Array.from(name);
  return chars.length <= max ? name : `${chars.slice(0, max - 6).join("")}…${chars.slice(-5).join("")}`;
}

// ---------- 持ち物まわりの純粋ロジック（v1.0.0） ----------

/** 候補と持ち物から参照されている写真ID（重複なし） */
export function referencedPhotoIds(data: Pick<WishlistData, "themes" | "ownedItems">): string[] {
  return [...new Set([
    ...data.themes.flatMap((theme) => theme.candidates.flatMap((candidate) => photoIdList(candidate.photos))),
    ...data.ownedItems.flatMap((item) => (item.photoId ? [item.photoId] : [])),
  ])];
}

/**
 * 消してよい写真：消す候補のうち、変更後のデータのどこからも参照されていないものだけ。
 * 持ち物は候補の写真を共有するので、テーマ・候補・持ち物を消すときや写真を差し替えるときは必ずこれを通す。
 */
export function unreferencedPhotoIds(candidates: readonly (string | null | undefined)[], after: Pick<WishlistData, "themes" | "ownedItems">): string[] {
  const used = new Set(referencedPhotoIds(after));
  return [...new Set(candidates.filter((id): id is string => Boolean(id)))].filter((id) => !used.has(id));
}

/** 照らし合わせ：同じカテゴリ・同じ種類で「持ってる」の持ち物（新しく登録した順） */
export function sameKindOwned(items: readonly OwnedItem[], category: Category, kind: string): OwnedItem[] {
  if (!kind) return [];
  return items
    .filter((item) => item.status === "持ってる" && item.category === category && item.kind === kind)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** 種類ごとの見出しにまとめる（1-2の一覧の順。一覧に無い種類は後ろに名前順、種類なしは最後） */
export function groupByKind(items: readonly OwnedItem[], category: Category | null): { kind: string; items: OwnedItem[] }[] {
  const map = new Map<string, OwnedItem[]>();
  for (const item of items) map.set(item.kind, [...(map.get(item.kind) ?? []), item]);
  return [...map.entries()]
    .sort(([a, ia], [b, ib]) => kindOrder(category ?? ia[0].category, a) - kindOrder(category ?? ib[0].category, b) || a.localeCompare(b, "ja"))
    .map(([kind, list]) => ({ kind, items: list.sort((x, y) => y.createdAt.localeCompare(x.createdAt)) }));
}

/** 補充の商品名を変えて保存するときに「前のはまだ残ってる？」と聞くか（前の商品名が空でなく、新しい商品名と違うとき） */
export function shouldAskLeftover(previousProductName: string, nextProductName: string): boolean {
  const before = previousProductName.trim();
  return before !== "" && before !== nextProductName.trim();
}

/** その補充の用途に、余りがあるか */
export function hasLeftover(items: readonly OwnedItem[], refillId: string): boolean {
  return items.some((item) => item.status === "余り" && item.refillId === refillId);
}

/** 補充を削除したとき：その余りは消さず、refillId だけ空にする */
export function detachRefill(items: readonly OwnedItem[], refillId: string, stamp: string): OwnedItem[] {
  return items.map((item) => (item.refillId === refillId ? { ...item, refillId: null, updatedAt: stamp } : item));
}

/** 余りの持ち物（補充の商品名を変えたとき、前の商品が残っている） */
export function leftoverFrom(refill: Pick<RefillItem, "id">, productName: string, kind: string, stamp: string, id: string): OwnedItem {
  return {
    id, name: productName.trim(), category: "日用品", kind, color: null, tags: [], photoId: null, status: "余り",
    price: null, purchasedDate: "", shop: "", satisfaction: null, purchaseNote: "", modelNumber: "", warrantyUntil: "",
    size: { width: null, depth: null, height: null }, releasedDate: "", releaseReason: null,
    refillId: refill.id, themeId: null, candidateId: null, memo: "", createdAt: stamp, updatedAt: stamp,
  };
}

/** 検索：名前・種類・色・タグ・メモ・型番 */
export function matchesOwned(item: OwnedItem, keyword: string): boolean {
  const k = keyword.trim().toLowerCase();
  if (!k) return true;
  return [item.name, item.kind, item.color ?? "", ...item.tags, item.memo, item.modelNumber].join(" ").toLowerCase().includes(k);
}

/** 大きさの表示：「幅120 × 奥行38 × 高さ40 cm」（入っているものだけ） */
export function sizeText(size: OwnedItem["size"]): string {
  const parts = [["幅", size.width], ["奥行", size.depth], ["高さ", size.height]].filter(([, v]) => v !== null).map(([label, v]) => `${label}${v}`);
  return parts.length ? `${parts.join(" × ")} cm` : "";
}

/** 前に使ったタグ（多い順） */
export function usedTags(items: readonly OwnedItem[]): string[] {
  const count = new Map<string, number>();
  for (const item of items) for (const tag of item.tags) count.set(tag, (count.get(tag) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja")).map(([tag]) => tag);
}

// ---------- 集計（段階3） ----------

/** 種類ごとの手持ちの数（「持ってる」だけ。カテゴリ→種類） */
export function ownedKindCounts(items: readonly OwnedItem[]): { category: Category; kind: string; count: number }[] {
  const map = new Map<string, { category: Category; kind: string; count: number }>();
  for (const item of items) {
    if (item.status !== "持ってる") continue;
    const key = `${item.category}\u0000${item.kind}`;
    const cur = map.get(key) ?? { category: item.category, kind: item.kind, count: 0 };
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => kindOrder(null, a.kind) - kindOrder(null, b.kind) || a.category.localeCompare(b.category, "ja") || a.kind.localeCompare(b.kind, "ja"));
}

/** 満足度の傾向：1〜5の件数（全期間）と、カテゴリごとの平均（3件以上のカテゴリだけ） */
export function satisfactionTrend(items: readonly OwnedItem[]): { counts: Map<Satisfaction, number>; total: number; byCategory: { category: Category; average: number; count: number }[] } {
  const rated = items.filter((item) => item.satisfaction !== null);
  const counts = new Map<Satisfaction, number>(sats.map((s) => [s, 0]));
  const sums = new Map<Category, { sum: number; count: number }>();
  for (const item of rated) {
    counts.set(item.satisfaction!, (counts.get(item.satisfaction!) ?? 0) + 1);
    const cur = sums.get(item.category) ?? { sum: 0, count: 0 };
    sums.set(item.category, { sum: cur.sum + item.satisfaction!, count: cur.count + 1 });
  }
  const byCategory = [...sums.entries()].filter(([, v]) => v.count >= 3).map(([category, v]) => ({ category, average: Math.round((v.sum / v.count) * 10) / 10, count: v.count })).sort((a, b) => b.average - a.average);
  return { counts, total: rated.length, byCategory };
}

/** 手放した物がある年（手放した日の暦年） */
export function releasedYears(items: readonly OwnedItem[]): number[] {
  return [...new Set(items.filter((i) => i.status === "手放した" && /^\d{4}-/.test(i.releasedDate)).map((i) => Number(i.releasedDate.slice(0, 4))))].sort((a, b) => a - b);
}

/** その年に手放した物の理由別（理由なしは「理由なし」） */
export function releasedByReason(items: readonly OwnedItem[], year: number): { reason: ReleaseReason | "理由なし"; items: OwnedItem[] }[] {
  const list = items.filter((i) => i.status === "手放した" && i.releasedDate.startsWith(`${year}-`));
  const reasons: (ReleaseReason | "理由なし")[] = ["売った", "捨てた", "譲った", "実家に置いた", "理由なし"];
  return reasons.map((reason) => ({ reason, items: list.filter((i) => (i.releaseReason ?? "理由なし") === reason) })).filter((g) => g.items.length > 0);
}
