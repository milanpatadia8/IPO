import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  AdminUser,
  AnalyticsTimeRange,
  VisitorEvent,
  VisitorEventType,
  VisitorPlatform,
  VisitorUserType,
} from '../../types/ipo';
import { api } from '../../lib/api';
import {
  computeVisitorAnalyticsSummary,
  EVENT_TYPE_LABELS,
  PLATFORM_LABELS,
  VALID_VISITOR_EVENT_TYPES,
  isAppPlatform,
} from '../../lib/analytics-core';
import { formatIndianTimestamp } from '../../lib/calculations';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  Users,
  Eye,
  Smartphone,
  Globe,
  Activity,
  RefreshCw,
  Search,
  RotateCcw,
  Monitor,
  Tablet,
  ArrowUpRight,
  UserCheck,
  Clock,
} from 'lucide-react';

interface AdminAnalyticsPageProps {
  adminUser: AdminUser;
}

type ChannelFilter = 'all' | 'website' | VisitorPlatform;

const RANGE_OPTIONS: Array<{ id: AnalyticsTimeRange; label: string }> = [
  { id: '24h', label: 'Last 24h' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'all', label: 'All Time' },
];

const EVENT_BADGE_STYLE: Record<VisitorEventType, string> = {
  page_view: 'bg-slate-100 text-slate-700 border-slate-200',
  ipo_view: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  search: 'bg-sky-50 text-sky-800 border-sky-200',
  filter: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  allotment_check: 'bg-amber-50 text-amber-800 border-amber-200',
  watchlist_toggle: 'bg-rose-50 text-rose-800 border-rose-200',
  ipo_apply: 'bg-[#14532D] text-white border-[#14532D]',
  calculator_use: 'bg-violet-50 text-violet-800 border-violet-200',
  auth_login: 'bg-teal-50 text-teal-800 border-teal-200',
  auth_signup: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  external_click: 'bg-stone-100 text-stone-700 border-stone-200',
  contact_submit: 'bg-blue-50 text-blue-800 border-blue-200',
};

export const AdminAnalyticsPage: React.FC<AdminAnalyticsPageProps> = ({ adminUser: _adminUser }) => {
  const [range, setRange] = useState<AnalyticsTimeRange>('30d');
  const [events, setEvents] = useState<VisitorEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<string>(new Date().toISOString());

  // Filters
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  const [eventTypeFilter, setEventTypeFilter] = useState<'all' | VisitorEventType>('all');
  const [userTypeFilter, setUserTypeFilter] = useState<'all' | VisitorUserType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleRows, setVisibleRows] = useState(40);

  const loadAnalytics = useCallback(async (selectedRange: AnalyticsTimeRange) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetVisitorAnalytics(selectedRange);
      setEvents(res.events || []);
      setLastRefreshed(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load visitor analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(range);
  }, [range, loadAnalytics]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (channelFilter === 'website' && isAppPlatform(ev.platform)) return false;
      if (channelFilter !== 'all' && channelFilter !== 'website' && ev.platform !== channelFilter) {
        return false;
      }
      if (eventTypeFilter !== 'all' && ev.event_type !== eventTypeFilter) return false;
      if (userTypeFilter !== 'all' && ev.user_type !== userTypeFilter) return false;
      if (q) {
        const hay = `${ev.action_label} ${ev.page_path} ${ev.page_title || ''} ${ev.target_slug || ''} ${ev.metadata_summary || ''} ${ev.actor_label || ''} ${ev.visitor_id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, channelFilter, eventTypeFilter, userTypeFilter, searchQuery]);

  const summary = useMemo(
    () => computeVisitorAnalyticsSummary(filteredEvents, 'all'),
    [filteredEvents]
  );

  const hasFilters =
    channelFilter !== 'all' ||
    eventTypeFilter !== 'all' ||
    userTypeFilter !== 'all' ||
    searchQuery.trim() !== '';

  const resetFilters = () => {
    setChannelFilter('all');
    setEventTypeFilter('all');
    setUserTypeFilter('all');
    setSearchQuery('');
    setVisibleRows(40);
  };

  const totalActionCount = summary.action_breakdown.reduce((acc, item) => acc + item.count, 0) || 1;
  const totalPlatformEvents =
    (Object.values(summary.platform_breakdown).reduce((acc, p) => acc + p.events, 0) || 1);

  const platformRows: Array<{
    key: VisitorPlatform;
    label: string;
    icon: React.ReactNode;
    barClass: string;
  }> = [
    {
      key: 'web_desktop',
      label: 'Website — Desktop',
      icon: <Monitor className="w-4 h-4 text-[#1E3A5F]" />,
      barClass: 'bg-[#1E3A5F]',
    },
    {
      key: 'web_mobile',
      label: 'Website — Mobile Browser',
      icon: <Globe className="w-4 h-4 text-[#14532D]" />,
      barClass: 'bg-[#14532D]',
    },
    {
      key: 'web_tablet',
      label: 'Website — Tablet',
      icon: <Tablet className="w-4 h-4 text-slate-600" />,
      barClass: 'bg-slate-600',
    },
    {
      key: 'app_pwa',
      label: 'Installed App (PWA)',
      icon: <Smartphone className="w-4 h-4 text-[#9A7426]" />,
      barClass: 'bg-[#9A7426]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1A1D23]">Visitor &amp; Activity Analytics</h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Track how many people visited the website and installed app, plus every action they took.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-white border border-[#E6DFD3] rounded-lg p-0.5 text-xs">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                  range === opt.id
                    ? 'bg-[#14532D] text-white'
                    : 'text-[#52525B] hover:text-[#1A1D23]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadAnalytics(range)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium bg-white border border-[#E6DFD3] hover:bg-[#FAF8F4] text-[#1A1D23] rounded-lg transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Unique Visitors</span>
            <Users className="w-4 h-4 text-[#14532D]" />
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-[#1A1D23] mt-1.5 block">
            {summary.unique_visitors.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-[#6B7280] mt-0.5 block">
            {summary.unique_sessions.toLocaleString('en-IN')} browsing session
            {summary.unique_sessions === 1 ? '' : 's'}
          </span>
        </div>

        <div className="bg-white border border-[#E6DFD3] rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Total Page Visits</span>
            <Eye className="w-4 h-4 text-[#1E3A5F]" />
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-[#1A1D23] mt-1.5 block">
            {summary.total_page_views.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-[#6B7280] mt-0.5 block">
            {summary.total_actions.toLocaleString('en-IN')} user action
            {summary.total_actions === 1 ? '' : 's'} logged
          </span>
        </div>

        <div className="bg-white border border-[#E6DFD3] rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Website vs App Visits</span>
            <Smartphone className="w-4 h-4 text-[#9A7426]" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#14532D]">
              {summary.website_visits.toLocaleString('en-IN')}
            </span>
            <span className="text-xs text-[#6B7280]">Web</span>
            <span className="text-slate-300">·</span>
            <span className="text-xl font-bold font-mono tabular-nums text-[#9A7426]">
              {summary.app_visits.toLocaleString('en-IN')}
            </span>
            <span className="text-xs text-[#6B7280]">App</span>
          </div>
          <span className="text-[11px] text-[#6B7280] mt-0.5 block">
            {summary.website_unique_visitors} web · {summary.app_unique_visitors} app unique users
          </span>
        </div>

        <div className="bg-white border border-[#E6DFD3] rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Signed-in vs Guests</span>
            <UserCheck className="w-4 h-4 text-teal-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#1A1D23]">
              {(
                summary.user_type_breakdown.member.unique_visitors +
                summary.user_type_breakdown.staff.unique_visitors
              ).toLocaleString('en-IN')}
            </span>
            <span className="text-xs text-[#6B7280]">Signed-in</span>
            <span className="text-slate-300">·</span>
            <span className="text-xl font-bold font-mono tabular-nums text-slate-600">
              {summary.user_type_breakdown.guest.unique_visitors.toLocaleString('en-IN')}
            </span>
            <span className="text-xs text-[#6B7280]">Guests</span>
          </div>
          <span className="text-[11px] text-[#6B7280] mt-0.5 block">
            Updated {formatIndianTimestamp(lastRefreshed)}
          </span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-[#E6DFD3] rounded-xl p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by action, IPO, page path, visitor ID, or member..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleRows(40);
            }}
            className="w-full h-9 pl-9 pr-3 text-xs bg-[#FAF8F4] border border-[#E6DFD3] rounded-lg outline-none focus:bg-white focus:border-[#14532D]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={channelFilter}
            onChange={(e) => {
              setChannelFilter(e.target.value as ChannelFilter);
              setVisibleRows(40);
            }}
            className="h-9 px-2.5 text-xs bg-[#FAF8F4] border border-[#E6DFD3] rounded-lg text-[#1A1D23] outline-none focus:bg-white focus:border-[#14532D]"
          >
            <option value="all">All Channels (Web + App)</option>
            <option value="website">Website (All Browsers)</option>
            <option value="web_desktop">Website — Desktop</option>
            <option value="web_mobile">Website — Mobile</option>
            <option value="web_tablet">Website — Tablet</option>
            <option value="app_pwa">Installed App (PWA)</option>
          </select>

          <select
            value={eventTypeFilter}
            onChange={(e) => {
              setEventTypeFilter(e.target.value as 'all' | VisitorEventType);
              setVisibleRows(40);
            }}
            className="h-9 px-2.5 text-xs bg-[#FAF8F4] border border-[#E6DFD3] rounded-lg text-[#1A1D23] outline-none focus:bg-white focus:border-[#14532D]"
          >
            <option value="all">All Visitor Actions</option>
            {VALID_VISITOR_EVENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {EVENT_TYPE_LABELS[type]}
              </option>
            ))}
          </select>

          <select
            value={userTypeFilter}
            onChange={(e) => {
              setUserTypeFilter(e.target.value as 'all' | VisitorUserType);
              setVisibleRows(40);
            }}
            className="h-9 px-2.5 text-xs bg-[#FAF8F4] border border-[#E6DFD3] rounded-lg text-[#1A1D23] outline-none focus:bg-white focus:border-[#14532D]"
          >
            <option value="all">All Visitors</option>
            <option value="guest">Guests Only</option>
            <option value="member">Logged-in Members</option>
            <option value="staff">Staff / Admin</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 h-9 px-2.5 text-xs text-[#52525B] hover:text-[#1A1D23] bg-[#FAF8F4] border border-[#E6DFD3] rounded-lg"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Daily Trend Chart */}
      <div className="bg-white border border-[#E6DFD3] rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-bold text-[#1A1D23]">Daily Visits &amp; Activity Trend</h2>
            <p className="text-[11px] text-[#6B7280]">
              Comparison of website visits, installed app visits, and user interactions (IST dates).
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-[#52525B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#14532D]" />
              Website Visits
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#9A7426]" />
              App Visits
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#1E3A5F]" />
              Actions
            </span>
          </div>
        </div>

        {loading && events.length === 0 ? (
          <div className="h-56 flex items-center justify-center text-xs text-[#6B7280]">
            Loading visitor traffic chart...
          </div>
        ) : summary.daily_trend.length === 0 ? (
          <div className="h-56 flex flex-col items-center justify-center text-center px-4 bg-[#FAF8F4] rounded-lg border border-dashed border-[#E6DFD3]">
            <Activity className="w-6 h-6 text-[#9A7426] mb-2" />
            <p className="text-xs font-semibold text-[#1A1D23]">
              No visitor traffic recorded for the selected filters yet
            </p>
            <p className="text-[11px] text-[#6B7280] mt-1 max-w-md">
              Visits and interactions from the public website and installed app appear here automatically in real time.
            </p>
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={summary.daily_trend}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="webVisitsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#14532D" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#14532D" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="appVisitsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#9A7426" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#9A7426" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#6B7280' }}
                  axisLine={{ stroke: '#E6DFD3' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#6B7280' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E6DFD3',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="website_visits"
                  name="Website Visits"
                  stroke="#14532D"
                  strokeWidth={2}
                  fill="url(#webVisitsGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="app_visits"
                  name="App Visits"
                  stroke="#9A7426"
                  strokeWidth={2}
                  fill="url(#appVisitsGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="actions"
                  name="User Actions"
                  stroke="#1E3A5F"
                  strokeWidth={1.75}
                  fill="none"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Platform Breakdown & Action Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Website vs App Channels */}
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
            <h2 className="text-sm font-bold text-[#1A1D23]">Website &amp; App Channels</h2>
            <span className="text-[11px] text-[#6B7280]">
              {summary.total_events.toLocaleString('en-IN')} total events
            </span>
          </div>

          <div className="space-y-3.5">
            {platformRows.map((row) => {
              const stats = summary.platform_breakdown[row.key];
              const pct = Math.round((stats.events / totalPlatformEvents) * 100);
              return (
                <div key={row.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#1A1D23]">
                      {row.icon}
                      <span>{row.label}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#52525B]">
                      <strong className="text-[#1A1D23]">{stats.unique_visitors}</strong> users ·{' '}
                      {stats.page_views} visits ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#F3EFE8] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${row.barClass}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* What Visitors Did */}
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
            <h2 className="text-sm font-bold text-[#1A1D23]">What Visitors Did</h2>
            <span className="text-[11px] text-[#6B7280]">Action breakdown</span>
          </div>

          {summary.action_breakdown.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6B7280]">
              No visitor actions recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {summary.action_breakdown.map((item) => {
                const pct = Math.round((item.count / totalActionCount) * 100);
                return (
                  <div key={item.event_type} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#1A1D23]">{item.label}</span>
                      <span className="font-mono tabular-nums text-[#52525B]">
                        <strong className="text-[#1A1D23]">
                          {item.count.toLocaleString('en-IN')}
                        </strong>{' '}
                        ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#F3EFE8] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#14532D] rounded-full"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Top Pages & Most Viewed IPOs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Pages */}
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
            <h2 className="text-sm font-bold text-[#1A1D23]">Most Visited Pages</h2>
            <span className="text-[11px] text-[#6B7280]">Top {summary.top_pages.length}</span>
          </div>

          {summary.top_pages.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6B7280]">
              No page views recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#F3EFE8] text-xs">
              {summary.top_pages.map((pg) => (
                <div key={pg.page_path} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#1A1D23] block truncate">
                      {pg.page_path}
                    </span>
                    <span className="text-[11px] text-[#6B7280] block truncate">
                      {pg.page_title}
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <span className="font-bold text-[#1A1D23] block">
                      {pg.views.toLocaleString('en-IN')} views
                    </span>
                    <span className="text-[11px] text-[#6B7280]">
                      {pg.unique_visitors} unique
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Most Viewed IPOs */}
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
            <h2 className="text-sm font-bold text-[#1A1D23]">Most Viewed IPOs</h2>
            <span className="text-[11px] text-[#6B7280]">Top {summary.top_ipos.length}</span>
          </div>

          {summary.top_ipos.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6B7280]">
              IPO detail views will appear here once visitors inspect individual IPO pages.
            </div>
          ) : (
            <div className="divide-y divide-[#F3EFE8] text-xs">
              {summary.top_ipos.map((ipo) => (
                <div key={ipo.slug} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#1A1D23] flex items-center gap-1 truncate">
                      <span className="truncate">{ipo.label}</span>
                      <ArrowUpRight className="w-3 h-3 text-[#6B7280] shrink-0" />
                    </span>
                    <span className="text-[11px] text-[#6B7280] font-mono block truncate">
                      /ipo/{ipo.slug}
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <span className="font-bold text-[#14532D] block">
                      {ipo.views.toLocaleString('en-IN')} views
                    </span>
                    <span className="text-[11px] text-[#6B7280]">
                      {ipo.unique_visitors} unique
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Detailed Visitor Activity Feed */}
      <div className="bg-white border border-[#E6DFD3] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EFECE6] pb-3">
          <div>
            <h2 className="text-sm font-bold text-[#1A1D23] flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#14532D]" />
              <span>
                Recent Visitor Activity Log ({filteredEvents.length.toLocaleString('en-IN')})
              </span>
            </h2>
            <p className="text-[11px] text-[#6B7280]">
              Chronological feed of every visit and action across website browsers and installed app.
            </p>
          </div>
          <span className="text-[11px] text-[#6B7280]">
            Showing {Math.min(visibleRows, filteredEvents.length)} of {filteredEvents.length}
          </span>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F4] text-[#52525B] border-b border-[#E6DFD3]">
              <tr>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Time (IST)</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Visitor</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Channel</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Action</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">What They Did</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Page / Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3EFE8]">
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#6B7280]">
                    {events.length === 0
                      ? 'No visitor events have been logged yet.'
                      : 'No visitor events match your current filters.'}
                  </td>
                </tr>
              ) : (
                filteredEvents.slice(0, visibleRows).map((ev) => {
                  const badgeStyle =
                    EVENT_BADGE_STYLE[ev.event_type] ||
                    'bg-slate-100 text-slate-700 border-slate-200';
                  const shortVisitor = ev.visitor_id.slice(-6).toUpperCase();
                  return (
                    <tr key={ev.id} className="hover:bg-[#FAF8F4]">
                      <td className="py-2.5 px-3 text-[11px] text-[#52525B] whitespace-nowrap font-mono tabular-nums">
                        {formatIndianTimestamp(ev.created_at)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-medium text-[#1A1D23]">
                          {ev.actor_label || `Guest #${shortVisitor}`}
                        </div>
                        <div className="text-[10px] text-[#6B7280] capitalize">
                          {ev.user_type} · ID {shortVisitor}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                            ev.platform === 'app_pwa'
                              ? 'bg-amber-50 text-[#9A7426] border-amber-200'
                              : 'bg-[#FAF8F4] text-[#1A1D23] border-[#E6DFD3]'
                          }`}
                        >
                          {ev.platform === 'app_pwa' ? (
                            <Smartphone className="w-3 h-3" />
                          ) : (
                            <Globe className="w-3 h-3" />
                          )}
                          <span>{PLATFORM_LABELS[ev.platform]}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-medium border ${badgeStyle}`}
                        >
                          {EVENT_TYPE_LABELS[ev.event_type]}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[#1A1D23] max-w-[240px] truncate">
                        {ev.action_label}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-[#52525B] max-w-[260px]">
                        <div className="font-mono truncate">{ev.page_path}</div>
                        {ev.metadata_summary && (
                          <div className="text-[#6B7280] truncate">{ev.metadata_summary}</div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredEvents.length > visibleRows && (
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              onClick={() => setVisibleRows((prev) => prev + 50)}
              className="px-4 py-2 text-xs font-medium text-[#1A1D23] bg-[#FAF8F4] hover:bg-[#EFECE6] border border-[#E6DFD3] rounded-lg transition-colors"
            >
              Load More Activity ({filteredEvents.length - visibleRows} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
