import { APP_NAME, OWNED_STATUSES, fmtDate, fmtPrice, isRefillVisible, kindOrder, lastPurchase, nextShowDate, now, photoSlots, refillName, satLabels } from "./helpers";
import type { OwnedItem, RefillItem, WishlistCandidate, WishlistData, WishlistTheme } from "./types";
import { sortPriceHistory } from "./priceHistory";
import { sizeText } from "./ownedLogic";

// ---------- Markdownエクスポート ----------

export const md = (v: unknown) => String(v ?? "").replaceAll("\r", " ").replaceAll("\n", " ").trim();

export const createMarkdown = ({ themes, refillItems, ownedItems }: WishlistData) => {
  const unpurchased = themes.filter((t) => t.status === "未購入");
  const scheduled = unpurchased.filter((t) => t.releaseDate).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
  const withCandidates = unpurchased.filter((t) => !t.releaseDate && t.candidates.length > 0);
  const themeOnly = unpurchased.filter((t) => !t.releaseDate && t.candidates.length === 0);
  const bought = themes.filter((t) => t.status === "買った"); // 買ってテーマを終えたもの
  const stopped = themes.filter((t) => t.status === "やめた");
  const visibleRefills = refillItems.filter(isRefillVisible);
  const waitingRefills = refillItems.filter((item) => !isRefillVisible(item));
  const photoLabel = (c: WishlistCandidate) => {
    const labels = photoSlots.filter((s) => c.photos[s.key]).map((s) => s.label);
    return labels.length ? labels.join("・") : "なし";
  };
  const candidateBlock = (c: WishlistCandidate) => {
    const history = sortPriceHistory(c.priceHistory).map((record) => `${record.date} ${fmtPrice(record.price)}`).join("、");
    return `- 店名：${md(c.shop)} ／ 金額：${fmtPrice(c.price)} ／ 写真：${photoLabel(c)} ／ 登録日：${fmtDate(c.createdAt)}${history ? ` ／ 値段の記録：${history}` : ""}${c.memo ? ` ／ メモ：${md(c.memo)}` : ""}`;
  };
  const themeBlock = (t: WishlistTheme) => `### ${md(t.title)}\n\n- カテゴリ：${t.category}${t.kind ? `\n- 種類：${md(t.kind)}` : ""}${t.releaseDate ? `\n- 発売日：${t.releaseDate}` : ""}\n- 欲しい理由：${md(t.reason)}\n- メモ：${md(t.memo)}\n- 登録日：${fmtDate(t.createdAt)}${t.candidates.length ? `\n\n候補：\n\n${t.candidates.map(candidateBlock).join("\n")}` : ""}`;
  const boughtBlock = (t: WishlistTheme) => {
    const candidate = t.candidates.find((c) => c.id === t.purchasedCandidateId);
    return `### ${md(t.title)}\n\n- カテゴリ：${t.category}${t.releaseDate ? `\n- 発売日：${t.releaseDate}` : ""}\n- 買った候補：${candidate ? md(candidate.shop) : "テーマそのもの"}\n- 購入日：${fmtDate(t.purchasedDate)}\n- 購入価格：${fmtPrice(t.purchasedPrice)}\n- 満足度：${t.satisfaction ? `${t.satisfaction}：${satLabels[t.satisfaction]}` : "未記入"}\n- 一言：${md(t.purchaseNote)}`;
  };
  const ownedLine = (o: OwnedItem) => {
    const parts = [
      o.kind ? `種類：${o.kind}` : "",
      o.color ? `色：${o.color}` : "",
      o.tags.length ? `タグ：${o.tags.map(md).join("・")}` : "",
      o.purchasedDate ? `買った日：${o.purchasedDate}` : "",
      o.price !== null ? `価格：${fmtPrice(o.price)}` : "",
      o.shop ? `店：${md(o.shop)}` : "",
      o.satisfaction ? `満足度：${o.satisfaction}：${satLabels[o.satisfaction]}` : "",
      o.purchaseNote ? `一言：${md(o.purchaseNote)}` : "",
      sizeText(o.size) ? `大きさ：${sizeText(o.size)}` : "",
      o.modelNumber ? `型番：${md(o.modelNumber)}` : "",
      o.warrantyUntil ? `保証期限：${o.warrantyUntil}` : "",
      o.status === "手放した" ? `手放した：${o.releasedDate || "日付なし"}${o.releaseReason ? `（${o.releaseReason}）` : ""}` : "",
      o.memo ? `メモ：${md(o.memo)}` : "",
    ].filter(Boolean);
    return `- ${md(o.name)}${parts.length ? `（${parts.join(" ／ ")}）` : ""}`;
  };
  const ownedSection = OWNED_STATUSES.map((status) => {
    const list = ownedItems.filter((o) => o.status === status);
    if (list.length === 0) return `### ${status}

該当なし`;
    const groups = new Map<string, OwnedItem[]>();
    for (const o of list) groups.set(`${o.category}｜${o.kind}`, [...(groups.get(`${o.category}｜${o.kind}`) ?? []), o]);
    const body = [...groups.entries()]
      .sort(([, a], [, b]) => a[0].category.localeCompare(b[0].category, "ja") || kindOrder(a[0].category, a[0].kind) - kindOrder(b[0].category, b[0].kind))
      .map(([, items]) => `#### ${items[0].category}${items[0].kind ? `・${items[0].kind}` : ""}

${items.map(ownedLine).join("\n")}`)
      .join("\n\n");
    return `### ${status}

${body}`;
  }).join("\n\n");
  const refillLine = (item: RefillItem) => `- ${md(refillName(item))}（前回：${fmtDate(lastPurchase(item)) || "未購入"} ／ 間隔：${item.intervalMonths}ヶ月${isRefillVisible(item) ? "" : ` ／ 次回表示：${nextShowDate(item)}`}）`;
  return `# ${APP_NAME} エクスポート

## 出力情報

- 出力日時：${now()}
- 未購入テーマ：${unpurchased.length}
- 買ったテーマ：${bought.length}
- やめたテーマ：${stopped.length}
- 補充リスト：${refillItems.length}
- 持ち物：${ownedItems.length}

## ほしいもの（発売予定）

${scheduled.map(themeBlock).join("\n\n") || "該当なし"}

## ほしいもの（候補あり）

${withCandidates.map(themeBlock).join("\n\n") || "該当なし"}

## ほしいもの（テーマだけ）

${themeOnly.map(themeBlock).join("\n\n") || "該当なし"}

## 持ち物

${ownedSection}

## 買って終えたテーマ

${bought.map(boughtBlock).join("\n\n") || "該当なし"}

## やめたテーマ

${stopped.map(themeBlock).join("\n\n") || "該当なし"}

## 補充リスト（表示中）

${visibleRefills.map(refillLine).join("\n") || "該当なし"}

## 補充リスト（待機中）

${waitingRefills.map(refillLine).join("\n") || "該当なし"}
`;
};
