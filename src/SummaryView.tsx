import { useListState } from "./navigation";
import { useState } from "react";
import { dateShort, fmtPrice, satLabels, sats } from "./helpers";
import { Icon } from "./Icon";
import { ownedKindCounts, releasedByReason, releasedYears, satisfactionTrend } from "./ownedLogic";
import { PhotoThumb } from "./PhotoThumb";
import type { Category, OwnedItem, ReleaseReason, WishlistTheme } from "./types";
import { purchaseYears, yearlySummary } from "./yearlySummary";

// ---------- 集計タブ（v1.0.0） ----------

/** 左右の矢印で年を移る見出し */
function YearNav({ years, year, onChange, label }: { years: number[]; year: number; onChange: (y: number) => void; label: string }) {
  const index = years.indexOf(year);
  return (
    <div className="bought-year-nav">
      <button type="button" className="icon-btn" aria-label={`${label}：前の年`} disabled={index <= 0} onClick={() => onChange(years[index - 1])}><Icon name="chevron-left" size={20} /></button>
      <h2>{year}年</h2>
      <button type="button" className="icon-btn" aria-label={`${label}：次の年`} disabled={index === years.length - 1} onClick={() => onChange(years[index + 1])}><Icon name="chevron-right" size={20} /></button>
    </div>
  );
}

/** 横棒の1行（満足度の横棒と同じ作り） */
function BarRow({ label, count, max, onClick }: { label: string; count: number; max: number; onClick?: () => void }) {
  const body = (
    <>
      <span className="bar-label">{label}</span>
      <div className="bought-satisfaction-track"><i style={{ width: `${max ? (count / max) * 100 : 0}%` }} /></div>
      <span className="bar-count">{count}件</span>
    </>
  );
  return onClick
    ? <button type="button" className="bought-satisfaction-row bar-btn" onClick={onClick}>{body}</button>
    : <div className="bought-satisfaction-row">{body}</div>;
}

export function SummaryView({ items, themes, onOpenKind, onOpenItem }: {
  items: OwnedItem[];
  themes: WishlistTheme[];
  onOpenKind: (category: Category, kind: string) => void;
  onOpenItem: (item: OwnedItem) => void;
}) {
  const years = purchaseYears(items);
  const [pickedYear, setPickedYear] = useListState<number | null>("pickedYear", null);
  const year = pickedYear !== null && years.includes(pickedYear) ? pickedYear : years[years.length - 1];
  const current = year === undefined ? null : yearlySummary(items, themes, year);

  const kindCounts = ownedKindCounts(items).filter((k) => k.kind);
  const kindMax = Math.max(0, ...kindCounts.map((k) => k.count));
  const trend = satisfactionTrend(items);
  const trendMax = Math.max(0, ...[...trend.counts.values()]);

  const rYears = releasedYears(items);
  const [pickedReleasedYear, setPickedReleasedYear] = useListState<number | null>("pickedReleasedYear", null);
  const rYear = pickedReleasedYear !== null && rYears.includes(pickedReleasedYear) ? pickedReleasedYear : rYears[rYears.length - 1];
  const released = rYear === undefined ? [] : releasedByReason(items, rYear);
  const releasedMax = Math.max(0, ...released.map((g) => g.items.length));
  const [openReason, setOpenReason] = useState<ReleaseReason | "理由なし" | null>(null);

  if (!current && kindCounts.length === 0 && trend.total === 0 && released.length === 0) {
    return <div className="screen-body"><p className="empty">持ち物を登録すると、ここに集計が出ます。</p></div>;
  }

  return (
    <div className="screen-body">
      {current && year !== undefined && (
        <section className="list-section">
          <h2 className="section-title">買ったもの</h2>
          <div className="card bought-year-card summary-card">
            <YearNav years={years} year={year} onChange={setPickedYear} label="買ったもの" />
            <p className="summary-total">{current.count}件・{fmtPrice(current.totalPrice)}{current.missingPrices > 0 && <span className="meta">（値段なし {current.missingPrices}件）</span>}</p>
            {current.categoryTotals.length > 0 && (
              <>
                <h3>分類ごとの額</h3>
                <ul className="summary-list">{current.categoryTotals.map(([category, amount]) => <li key={category}><span>{category}</span><b>{fmtPrice(amount)}</b></li>)}</ul>
              </>
            )}
            <h3>満足度ごとの件数</h3>
            <div className="bought-satisfaction">
              {sats.map((sat) => <BarRow key={sat} label={satLabels[sat]} count={current.satisfactionCounts.get(sat) ?? 0} max={current.count} />)}
            </div>
            <h3>候補に入れてから買うまで</h3>
            <p>中央値 {current.medianDays === null ? "—" : `${current.medianDays}日`}・最長 {current.longest ? `${current.longest.title} ${current.longest.days}日` : "—"}</p>
          </div>
        </section>
      )}

      {kindCounts.length > 0 && (
        <section className="list-section">
          <h2 className="section-title">種類ごとの手持ち</h2>
          <div className="card bought-year-card summary-card">
            <div className="bought-satisfaction">
              {kindCounts.map((k) => <BarRow key={`${k.category}-${k.kind}`} label={k.kind} count={k.count} max={kindMax} onClick={() => onOpenKind(k.category, k.kind)} />)}
            </div>
          </div>
        </section>
      )}

      {trend.total > 0 && (
        <section className="list-section">
          <h2 className="section-title">満足度の傾向<span className="count">{trend.total}</span></h2>
          <div className="card bought-year-card summary-card">
            <div className="bought-satisfaction">
              {sats.map((sat) => <BarRow key={sat} label={satLabels[sat]} count={trend.counts.get(sat) ?? 0} max={trendMax} />)}
            </div>
            {trend.byCategory.length > 0 && (
              <>
                <h3>カテゴリごとの平均（3件以上）</h3>
                <ul className="summary-list">{trend.byCategory.map((c) => <li key={c.category}><span>{c.category}</span><b>{c.average.toFixed(1)}<span className="meta">（{c.count}件）</span></b></li>)}</ul>
              </>
            )}
          </div>
        </section>
      )}

      {rYear !== undefined && released.length > 0 && (
        <section className="list-section">
          <h2 className="section-title">手放した物</h2>
          <div className="card bought-year-card summary-card">
            <YearNav years={rYears} year={rYear} onChange={(y) => { setPickedReleasedYear(y); setOpenReason(null); }} label="手放した物" />
            <div className="bought-satisfaction">
              {released.map((g) => <BarRow key={g.reason} label={g.reason} count={g.items.length} max={releasedMax} onClick={() => setOpenReason(openReason === g.reason ? null : g.reason)} />)}
            </div>
            {openReason && (
              <div className="list-rows summary-released">
                {(released.find((g) => g.reason === openReason)?.items ?? []).map((item) => (
                  <button type="button" className="owned-row" key={item.id} onClick={() => onOpenItem(item)}>
                    <PhotoThumb photoId={item.photoId} className="thumb small-thumb" />
                    <span className="row-main">
                      <span className="row-title">{item.name}</span>
                      <span className="row-sub">{[item.releasedDate ? dateShort(item.releasedDate) : "", [item.category, item.kind].filter(Boolean).join("・")].filter(Boolean).join(" · ")}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
