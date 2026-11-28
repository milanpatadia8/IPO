import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { ArrowRight, Calendar } from 'lucide-react';
import { IPO, IPOCategory } from '../types/ipo';
import {
  buildMarketSubscriptionTrend30d,
  formatCrores,
  MarketSubscriptionDayPoint,
} from '../lib/calculations';

interface MarketOverviewProps {
  ipos: IPO[];
  loading?: boolean;
  navigate: (route: string) => void;
  activeCategory?: IPOCategory | 'all';
  onCategoryChange?: (category: IPOCategory | 'all') => void;
}

type ChartMode = 'total' | 'categories';

function formatMultipleAxis(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}kx`;
  if (value >= 100) return `${Math.round(value)}x`;
  if (value === 0) return '0x';
  return `${Number(value.toFixed(1))}x`;
}

export const MarketOverview: React.FC<MarketOverviewProps> = ({
  ipos,
  loading = false,
  navigate,
  activeCategory,
  onCategoryChange,
}) => {
  const [internalCategory, setInternalCategory] = useState<IPOCategory | 'all'>('all');
  const [chartMode, setChartMode] = useState<ChartMode>('total');

  const category = activeCategory ?? internalCategory;
  const handleCategorySelect = (next: IPOCategory | 'all') => {
    if (onCategoryChange) {
      onCategoryChange(next);
    } else {
      setInternalCategory(next);
    }
  };

  const trend = useMemo(
    () => buildMarketSubscriptionTrend30d(ipos, { category, days: 30 }),
    [ipos, category]
  );

  const yDomainMax = useMemo(() => {
    if (!trend.hasDemandData) return 10;
    const peakVal =
      chartMode === 'total'
        ? Math.max(...trend.points.map((p) => p.totalDemand), 1)
        : Math.max(
            ...trend.points.flatMap((p) => [p.qibDemand, p.niiDemand, p.retailDemand, p.totalDemand]),
            1
          );
    return Math.ceil(peakVal * 1.15);
  }, [trend, chartMode]);

  const maxActiveIssues = useMemo(() => {
    return Math.max(...trend.points.map((p) => p.activeIpoCount), 1);
  }, [trend.points]);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, route: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(route);
  };

  if (loading) {
    return (
      <section
        aria-label="Market Overview loading"
        className="bg-white border border-[#E6DFD3] rounded-2xl overflow-hidden shadow-2xs"
      >
        <div className="px-6 py-5 border-b border-[#F2ECE1] flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-pulse">
          <div className="space-y-2">
            <div className="h-5 w-40 bg-[#F2ECE1] rounded" />
            <div className="h-3.5 w-64 bg-[#F2ECE1] rounded" />
          </div>
          <div className="h-9 w-52 bg-[#F2ECE1] rounded-lg" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#F2ECE1] border-b border-[#F2ECE1] animate-pulse">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="px-6 py-4 space-y-2">
              <div className="h-3 w-28 bg-[#F2ECE1] rounded" />
              <div className="h-6 w-20 bg-[#F2ECE1] rounded" />
            </div>
          ))}
        </div>
        <div className="p-6">
          <div className="h-[270px] sm:h-[300px] w-full bg-[#FAF6EE] rounded-xl animate-pulse" />
        </div>
      </section>
    );
  }

  const latestDemand = trend.latestActiveDay?.totalDemand ?? 0;
  const peakDemand = trend.peakDay?.totalDemand ?? 0;
  const hasBidValue = Boolean(
    trend.latestActiveDay?.estimatedBidValueCr || trend.peakDay?.estimatedBidValueCr
  );
  const displayBidValueCr =
    trend.latestActiveDay?.estimatedBidValueCr || trend.peakDay?.estimatedBidValueCr || 0;

  return (
    <section
      aria-label="Market Overview — 30-Day Subscription Demand"
      className="bg-white border border-[#E6DFD3] rounded-2xl overflow-hidden shadow-2xs"
    >
      {/* Header Toolbar */}
      <div className="px-5 py-5 sm:px-6 border-b border-[#F2ECE1] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-display font-bold text-[#1C1917] tracking-tight">
            Market Overview
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-[#57534E]">
            <span>30-Day Total Subscription Demand</span>
            <span aria-hidden="true" className="text-[#C9BEA9]">
              ·
            </span>
            <span>Active NSE &amp; BSE IPOs</span>
            {trend.points.length > 0 && (
              <>
                <span aria-hidden="true" className="text-[#C9BEA9]">
                  ·
                </span>
                <span className="font-mono tabular-nums text-[#78716C]">
                  {trend.points[0].label} – {trend.points[trend.points.length - 1].label}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Clean Single-Line Segmented Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Filter market overview by board category"
            className="inline-flex items-center gap-1 p-1 bg-[#EFE9DD] border border-[#E6DFD3] rounded-lg"
          >
            {(['all', 'Mainboard', 'SME'] as const).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategorySelect(cat)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-[#1C1917] shadow-2xs'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  {cat === 'all' ? 'All Boards' : cat}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Select chart series mode"
            className="inline-flex items-center gap-1 p-1 bg-[#EFE9DD] border border-[#E6DFD3] rounded-lg"
          >
            <button
              type="button"
              onClick={() => setChartMode('total')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'total'
                  ? 'bg-[#14532D] text-white shadow-2xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              Total Demand
            </button>
            <button
              type="button"
              onClick={() => setChartMode('categories')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'categories'
                  ? 'bg-[#14532D] text-white shadow-2xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              By Category
            </button>
          </div>
        </div>
      </div>

      {/* Single-Elevation 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#F2ECE1] border-b border-[#F2ECE1] bg-[#FDFBF7]">
        <div className="px-5 py-4 sm:px-6">
          <div className="text-xs font-medium text-[#57534E]">Latest Active Demand</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-mono font-bold tabular-nums text-[#14532D]">
              {trend.hasDemandData ? `${latestDemand.toFixed(2)}x` : '—'}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-[#78716C] tabular-nums">
            {trend.latestActiveDay
              ? `${trend.latestActiveDay.label} · ${trend.latestActiveDay.reportingIpoCount} ${
                  trend.latestActiveDay.reportingIpoCount === 1 ? 'issue' : 'issues'
                }`
              : 'Awaiting bidding data'}
          </div>
        </div>

        <div className="px-5 py-4 sm:px-6">
          <div className="text-xs font-medium text-[#57534E]">30-Day Peak Demand</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-mono font-bold tabular-nums text-[#1C1917]">
              {trend.hasDemandData ? `${peakDemand.toFixed(2)}x` : '—'}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-[#78716C] tabular-nums">
            {trend.peakDay
              ? `${trend.peakDay.label} · ${trend.peakDay.reportingIpoCount} ${
                  trend.peakDay.reportingIpoCount === 1 ? 'issue' : 'issues'
                }`
              : 'No peak recorded yet'}
          </div>
        </div>

        <div className="px-5 py-4 sm:px-6">
          <div className="text-xs font-medium text-[#57534E]">Active Issues (30d)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-mono font-bold tabular-nums text-[#1C1917]">
              {trend.distinctActiveIposCount}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-[#78716C] tabular-nums">
            {trend.currentlyOngoingCount} currently open · {trend.totalSnapshotsInWindow} updates
          </div>
        </div>

        <div className="px-5 py-4 sm:px-6">
          <div className="text-xs font-medium text-[#57534E]">
            {hasBidValue ? 'Indicated Demand Book' : '30-Day Daily Avg'}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-mono font-bold tabular-nums text-[#9A5B13]">
              {!trend.hasDemandData
                ? '—'
                : hasBidValue
                ? formatCrores(displayBidValueCr)
                : `${trend.avgDailyDemand.toFixed(2)}x`}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-[#78716C] tabular-nums">
            {hasBidValue
              ? `Avg ${trend.avgDailyDemand.toFixed(2)}x across active days`
              : 'Mean cumulative multiple'}
          </div>
        </div>
      </div>

      {/* Main Chart Body */}
      <div className="px-4 pt-5 pb-4 sm:px-6">
        {!trend.hasDemandData ? (
          <div className="py-12 px-4 text-center space-y-3 bg-[#FAF7F1] border border-dashed border-[#DFD6C7] rounded-xl">
            <div className="w-10 h-10 rounded-lg bg-white border border-[#E6DFD3] flex items-center justify-center mx-auto text-[#78716C]">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="text-base font-semibold text-[#1C1917]">
                No 30-Day Subscription Snapshots Yet
              </h3>
              <p className="text-sm text-[#57534E] leading-relaxed">
                {category === 'all'
                  ? 'Total subscription demand across active NSE and BSE IPOs will plot here automatically once live bidding snapshots are recorded for open offerings.'
                  : `No ${category} IPO subscription snapshots have been recorded in the last 30 days. Switch to All Boards or inspect upcoming offerings.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {category !== 'all' && (
                <button
                  type="button"
                  onClick={() => handleCategorySelect('all')}
                  className="px-4 py-2 text-xs font-medium bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg transition-colors whitespace-nowrap"
                >
                  View All Boards
                </button>
              )}
              <a
                href="/ipo/ongoing"
                onClick={(e) => handleLinkClick(e, '/ipo/ongoing')}
                className="px-4 py-2 text-xs font-medium bg-white hover:bg-[#FAF6EE] text-[#1C1917] border border-[#DFD6C7] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Live Bidding Desk</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
              <a
                href="/calendar"
                onClick={(e) => handleLinkClick(e, '/calendar')}
                className="px-4 py-2 text-xs font-medium bg-white hover:bg-[#FAF6EE] text-[#1C1917] border border-[#DFD6C7] rounded-lg transition-colors whitespace-nowrap"
              >
                IPO Calendar
              </a>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Inline Series Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                {chartMode === 'total' ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1917]">
                      <span className="w-3 h-0.5 bg-[#14532D] inline-block" />
                      Total Subscription (x)
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#57534E]">
                      <span className="w-2.5 h-2.5 bg-[#E6DFD3] inline-block rounded-[2px]" />
                      Active IPO Count
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1917]">
                      <span className="w-3 h-0.5 bg-[#1E3A5F] inline-block" />
                      QIB (Institutional)
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1917]">
                      <span className="w-3 h-0.5 bg-[#B45309] inline-block" />
                      NII / HNI
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1917]">
                      <span className="w-3 h-0.5 bg-[#15803D] inline-block" />
                      Retail (RII)
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#78716C]">
                      <span className="w-3 h-0.5 border-t border-dashed border-[#57534E] inline-block" />
                      Combined Total
                    </span>
                  </>
                )}
              </div>
              <span className="font-mono tabular-nums text-[#78716C]">
                Cumulative multiples across active issues
              </span>
            </div>

            {/* Recharts 30-Day Trend Canvas */}
            <div className="h-[270px] sm:h-[300px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <ComposedChart
                  data={trend.points}
                  margin={{ top: 10, right: 12, left: -10, bottom: 2 }}
                >
                  <defs>
                    <linearGradient id="marketDemandAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#14532D" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#14532D" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>

                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EFE9DD" />

                  <XAxis
                    dataKey="label"
                    stroke="#78716C"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#E6DFD3' }}
                    interval="preserveStartEnd"
                    minTickGap={28}
                  />

                  <YAxis
                    yAxisId="demand"
                    stroke="#78716C"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    domain={[0, yDomainMax]}
                    tickFormatter={formatMultipleAxis}
                    width={52}
                  />

                  {chartMode === 'total' && (
                    <YAxis
                      yAxisId="count"
                      orientation="right"
                      hide
                      domain={[0, Math.max(maxActiveIssues * 3, 4)]}
                    />
                  )}

                  {yDomainMax >= 2 && (
                    <ReferenceLine
                      yAxisId="demand"
                      y={1}
                      stroke="#9A5B13"
                      strokeDasharray="3 3"
                      strokeOpacity={0.55}
                    />
                  )}

                  <Tooltip
                    cursor={{ stroke: '#C9BEA9', strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0].payload as MarketSubscriptionDayPoint;
                      return (
                        <div className="bg-[#1C1917] text-white p-3.5 rounded-xl shadow-xl border border-[#292524] text-xs min-w-[235px] max-w-[280px] space-y-2.5">
                          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-2">
                            <span className="font-semibold text-white">{pt.fullDate}</span>
                            <span className="text-[#D6D3D1] font-mono tabular-nums">
                              {pt.activeIpoCount} active
                            </span>
                          </div>

                          <div className="space-y-1.5 font-mono tabular-nums">
                            <div className="flex items-center justify-between gap-4">
                              <span className="font-sans text-[#D6D3D1]">Total Demand</span>
                              <span className="font-bold text-[#86EFAC] text-sm">
                                {pt.totalDemand.toFixed(2)}x
                              </span>
                            </div>

                            {pt.reportingIpoCount > 0 && (
                              <>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="font-sans text-[#A8A29E]">QIB (Institutions)</span>
                                  <span className="text-white">{pt.qibDemand.toFixed(2)}x</span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="font-sans text-[#A8A29E]">NII / HNI</span>
                                  <span className="text-[#FCD34D]">{pt.niiDemand.toFixed(2)}x</span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="font-sans text-[#A8A29E]">Retail (RII)</span>
                                  <span className="text-[#6EE7B7]">{pt.retailDemand.toFixed(2)}x</span>
                                </div>
                              </>
                            )}

                            {pt.estimatedBidValueCr > 0 && (
                              <div className="flex items-center justify-between gap-4 pt-1 border-t border-white/10">
                                <span className="font-sans text-[#D6D3D1]">Indicated Book</span>
                                <span className="font-semibold text-white">
                                  {formatCrores(pt.estimatedBidValueCr)}
                                </span>
                              </div>
                            )}
                          </div>

                          {pt.contributors.length > 0 ? (
                            <div className="pt-2 border-t border-white/10 space-y-1">
                              <div className="text-[11px] text-[#A8A29E]">
                                Active Contributors
                              </div>
                              {pt.contributors.slice(0, 3).map((c) => (
                                <div
                                  key={c.ipoId}
                                  className="flex items-center justify-between gap-3 text-[11px]"
                                >
                                  <span className="truncate text-[#E7E5E4]">{c.companyName}</span>
                                  <span className="font-mono tabular-nums text-white shrink-0">
                                    {c.totalMultiple.toFixed(2)}x
                                  </span>
                                </div>
                              ))}
                              {pt.contributors.length > 3 && (
                                <div className="text-[11px] text-[#A8A29E]">
                                  +{pt.contributors.length - 3} more active issues
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="pt-1.5 border-t border-white/10 text-[11px] text-[#A8A29E]">
                              No bidding snapshots logged on this date
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />

                  {chartMode === 'total' ? (
                    <>
                      <Bar
                        yAxisId="count"
                        dataKey="activeIpoCount"
                        name="Active IPOs"
                        fill="#E6DFD3"
                        radius={[3, 3, 0, 0]}
                        maxBarSize={14}
                        isAnimationActive={false}
                      />
                      <Area
                        yAxisId="demand"
                        type="monotone"
                        dataKey="totalDemand"
                        name="Total Subscription"
                        stroke="#14532D"
                        strokeWidth={2.25}
                        fill="url(#marketDemandAreaFill)"
                        dot={false}
                        activeDot={{ r: 5, fill: '#14532D', stroke: '#FFFFFF', strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                    </>
                  ) : (
                    <>
                      <Line
                        yAxisId="demand"
                        type="monotone"
                        dataKey="totalDemand"
                        name="Total"
                        stroke="#57534E"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                        activeDot={{ r: 4, fill: '#57534E', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                        isAnimationActive={false}
                      />
                      <Line
                        yAxisId="demand"
                        type="monotone"
                        dataKey="qibDemand"
                        name="QIB"
                        stroke="#1E3A5F"
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4.5, fill: '#1E3A5F', stroke: '#FFFFFF', strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                      <Line
                        yAxisId="demand"
                        type="monotone"
                        dataKey="niiDemand"
                        name="NII"
                        stroke="#B45309"
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4.5, fill: '#B45309', stroke: '#FFFFFF', strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                      <Line
                        yAxisId="demand"
                        type="monotone"
                        dataKey="retailDemand"
                        name="Retail"
                        stroke="#15803D"
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4.5, fill: '#15803D', stroke: '#FFFFFF', strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                    </>
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Footer: Top Active Contributors & Source Provenance */}
      <div className="px-5 py-3.5 sm:px-6 border-t border-[#F2ECE1] bg-[#FAF7F1] flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs">
        {trend.topActiveContributors.length > 0 ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[#57534E]">
            <span className="font-medium text-[#1C1917] shrink-0">Leading Active Demand:</span>
            {trend.topActiveContributors.slice(0, 3).map((item, idx) => (
              <React.Fragment key={item.ipoId}>
                {idx > 0 && (
                  <span aria-hidden="true" className="text-[#C9BEA9]">
                    ·
                  </span>
                )}
                <a
                  href={`/ipo/${item.slug}`}
                  onClick={(e) => handleLinkClick(e, `/ipo/${item.slug}`)}
                  className="inline-flex items-center gap-1.5 hover:text-[#14532D] transition-colors"
                >
                  <span className="font-medium text-[#1C1917] hover:text-[#14532D] truncate max-w-[160px]">
                    {item.companyName}
                  </span>
                  <span className="font-mono tabular-nums text-[#14532D] font-semibold">
                    {item.totalMultiple.toFixed(2)}x
                  </span>
                </a>
              </React.Fragment>
            ))}
          </div>
        ) : (
          <div className="text-[#78716C]">
            Rolling 30-day Indian Standard Time (IST) primary-market subscription tracker
          </div>
        )}

        <div className="text-[#78716C] shrink-0 md:text-right">
          Source: NSE &amp; BSE subscription snapshots
        </div>
      </div>
    </section>
  );
};
