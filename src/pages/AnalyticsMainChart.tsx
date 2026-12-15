import { useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent, RefObject } from 'react';
import { Area, AreaChart, CartesianGrid, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartBar } from '../components/ui/chart-bar';
import { niceTicks } from '../components/ui/chart-bar-utils/chart-kit';
import RubberSegment from '../components/ui/RubberSegment';
import { useMobilePeriodPicker } from '../components/ui/MobilePeriodPicker';
import { compactMoney, money } from '../lib/finance';
import type { Currency } from '../lib/finance';

export type AnalyticsChartPoint = { label: string; from: string; to: string; value: number; comparison?: number };
type Props = {
  title: string;
  subtitle: string;
  data: AnalyticsChartPoint[];
  compare: boolean;
  currency: Currency;
  format: 'money' | 'count';
  kind: 'area' | 'bar';
  setKind: (kind: 'area' | 'bar') => void;
  options?: { value: string; label: string }[];
  option?: string;
  setOption?: (value: string) => void;
  unavailable?: boolean;
  empty?: boolean;
  selected: AnalyticsChartPoint | null;
  setSelected: (value: AnalyticsChartPoint | null) => void;
};
const AreaIcon = () => <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 16h16M2 13l5-5 4 3 6-7" /><path d="M2 13v3h15V4l-6 7-4-3-5 5Z" fill="currentColor" fillOpacity=".16" stroke="none" /></svg>;
const BarsIcon = () => <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M2 17h16M4 17V9h3v8M9 17V4h3v13M14 17v-6h3v6" /></svg>;

function axisText(value: number, format: Props['format'], currency: Currency) {
  return format === 'money' ? compactMoney(value, currency) : new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

function FixedAxis({ ticks, format, currency, bar, height }: { ticks: number[]; format: Props['format']; currency: Currency; bar: boolean; height: number }) {
  const low = ticks[0], span = ticks[ticks.length - 1] - low || 1;
  return <div className={`analytics-chart-axis${bar ? ' analytics-chart-axis--bar' : ''}`} style={bar ? { height: height - 8 } : undefined} aria-hidden="true">
    {ticks.map(value => <span key={value} style={{ top: `${(1 - (value - low) / span) * 100}%` }}>{axisText(value, format, currency)}</span>)}
  </div>;
}

function useScrollToLatest(ref: RefObject<HTMLDivElement | null>, enabled: boolean, key: string) {
  useEffect(() => {
    const viewport = ref.current;
    if (!enabled || !viewport) return;
    let touched = false;
    let frame = 0;
    const scrollRight = () => {
      if (!touched) viewport.scrollLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(scrollRight); };
    const observer = new ResizeObserver(schedule);
    observer.observe(viewport);
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);
    const stop = () => { touched = true; observer.disconnect(); };
    viewport.addEventListener('pointerdown', stop, { passive: true });
    viewport.addEventListener('wheel', stop, { passive: true });
    schedule();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); viewport.removeEventListener('pointerdown', stop); viewport.removeEventListener('wheel', stop); };
  }, [ref, enabled, key]);
}

export function AnalyticsMainChart({ title, subtitle, data, compare, currency, format, kind, setKind, options, option, setOption, unavailable, empty, selected, setSelected }: Props) {
  const mobile = useMobilePeriodPicker();
  const viewportRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number; left: number; moved: boolean } | null>(null);
  const firstDate = data[0]?.from, lastDate = data.at(-1)?.to;
  useScrollToLatest(viewportRef, mobile, `${kind}:${firstDate}:${lastDate}:${data.length}:${unavailable}:${empty}`);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (mobile && kind === 'area' && event.pointerType === 'touch') gesture.current = { x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (current && Math.hypot(event.clientX - current.x, event.clientY - current.y) > 8) current.moved = true;
  };
  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (current && (current.moved || Math.abs(event.currentTarget.scrollLeft - current.left) > 2)) { event.preventDefault(); event.stopPropagation(); }
    gesture.current = null;
  };
  const color = format === 'count' ? '#4935A5' : option === 'expenses' ? '#B64E5D' : '#16845E';
  const formatter = (value: number) => format === 'money' ? money(Math.round(value * 100), currency) : new Intl.NumberFormat().format(value);
  const axis = (value: number) => axisText(value, format, currency);
  const series = [{ key: 'value', label: title, color }, ...(compare ? [{ key: 'comparison', label: 'Comparison', color: '#A698D9' }] : [])];
  const values = data.flatMap(item => [item.value, ...(compare && item.comparison !== undefined ? [item.comparison] : [])]);
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
  const profit = option === 'profit' && format === 'money';
  const profitLow = Math.min(0, ...data.map(item => item.value));
  const profitHigh = Math.max(0, ...data.map(item => item.value));
  const zero = profitHigh > profitLow ? profitHigh / (profitHigh - profitLow) * 100 : 100;
  const profitStroke = profitHigh <= 0 ? '#B64E5D' : profitLow < 0 ? 'url(#analytics-profit-line)' : color;
  const barHeight = mobile ? 180 : 210;
  const plotWidth = mobile ? `max(100%, ${data.length * (kind === 'bar' ? 54 : 52) + 58}px)` : '100%';
  const onClick = (event: unknown) => setSelected((event as { activePayload?: { payload: AnalyticsChartPoint }[] } | null)?.activePayload?.[0]?.payload || null);
  return <section className={'analytics-panel finance-panel finance-chart analytics-performance' + (kind === 'bar' ? ' finance-chart--bar' : '')}>
    <div className="finance-panel__head"><div><h2>{title}</h2><p>{subtitle}</p></div><div className="finance-chart__controls">
      {options && option && setOption && <select aria-label="Chart metric" value={option} onChange={event => setOption(event.target.value)}>{options.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>}
      <RubberSegment className="analytics-rubber-chart-types" trackColor="#eeeafa" thumbColor="#fff" textColor="#35265e" activeTextColor="#27187e" aria-label="Chart type" items={[{ value: 'area', label: 'Area', icon: <AreaIcon /> }, { value: 'bar', label: 'Bar', icon: <BarsIcon /> }]} value={kind} onChange={value => setKind(value as 'area' | 'bar')} size="md" />
    </div></div>
    {unavailable ? <div className="finance-empty">Some records lack a currency or exchange rate. Resolve them to view an accurate chart.</div> : empty ? <div className="finance-empty">No activity in this period.</div> : <div className={`finance-chart__body${mobile ? ' analytics-chart-body--fixed-axis' : ''}`}><div className="finance-chart__viewport" ref={viewportRef} onPointerDownCapture={onPointerDown} onPointerMoveCapture={onPointerMove} onClickCapture={onClickCapture}><div className="finance-chart__plot" style={{ minWidth: plotWidth }}>
      {kind === 'bar' ? <ChartBar data={data.map(item => ({ label: item.label, value: item.value, ...(item.comparison === undefined ? {} : { comparison: item.comparison }) }))} index="label" series={series} negativeColor={profit ? '#B64E5D' : undefined} showYAxis={!mobile} axisValueFormat={mobile ? axis : undefined} showLegend={!mobile && compare} mobileTapHold={mobile} currency={currency} title={title} description={subtitle} height={barHeight} surface="light" bare total="none" valueFormat={formatter} animate duration={.85} /> : <ResponsiveContainer width="100%" height="100%"><AreaChart data={data} margin={{ top: 8, right: 12, left: mobile ? 0 : -18, bottom: 0 }} onClick={onClick}>
        <defs><linearGradient id="analytics-main-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={.24} />{profit && profitLow < 0 && <><stop offset={`${zero}%`} stopColor={color} stopOpacity={0} /><stop offset={`${zero}%`} stopColor="#B64E5D" stopOpacity={0} /></>}<stop offset="100%" stopColor={profit ? '#B64E5D' : color} stopOpacity={profit && profitLow < 0 ? .16 : 0} /></linearGradient>{profit && <linearGradient id="analytics-profit-line" x1="0" y1="0" x2="0" y2="1"><stop offset={`${zero}%`} stopColor="#16845E" /><stop offset={`${Math.min(100, zero + 3)}%`} stopColor="#B64E5D" /></linearGradient>}</defs>
        <CartesianGrid vertical={false} stroke="#e7e3f0" strokeDasharray="3 5" />
        <XAxis dataKey="label" axisLine={false} tickLine={false} interval={mobile ? 'preserveStartEnd' : 0} minTickGap={mobile ? 18 : undefined} tick={{ fill: '#7e7891', fontSize: 11 }} dy={8} />
        <YAxis axisLine={false} tickLine={false} allowDecimals={format !== 'count'} hide={mobile} ticks={mobile ? ticks : undefined} domain={mobile ? [ticks[0], ticks[ticks.length - 1]] : undefined} width={mobile ? 0 : undefined} tick={{ fill: '#7e7891', fontSize: 11 }} tickFormatter={value => axis(Number(value))} />
        <Tooltip trigger={mobile ? 'click' : 'hover'} formatter={(value, name) => [formatter(Number(value)), name === 'comparison' ? 'Comparison' : title]} contentStyle={{ border: '1px solid #ded8ee', borderRadius: 10, boxShadow: '0 12px 32px #21145218', fontSize: 12 }} />
        {compare && !mobile && <Legend formatter={key => key === 'comparison' ? 'Comparison' : title} />}
        <Area type="monotone" dataKey="value" name="value" stroke={profit ? profitStroke : color} strokeWidth={2.5} fill="url(#analytics-main-fill)" activeDot={{ r: 5, fill: profit && profitHigh <= 0 ? '#B64E5D' : color }} isAnimationActive animationDuration={850} animationEasing="ease-in-out" />
        {compare && <Line type="monotone" dataKey="comparison" name="comparison" stroke="#A698D9" strokeWidth={2} strokeDasharray="5 5" dot={false} isAnimationActive animationDuration={850} />}
      </AreaChart></ResponsiveContainer>}
    </div></div>{mobile && <FixedAxis ticks={ticks} format={format} currency={currency} bar={kind === 'bar'} height={barHeight} />}</div>}
    {selected && <p className="finance-chart__caption">{selected.from} to {selected.to} · {formatter(selected.value)}</p>}
  </section>;
}

export function AnalyticsRevenueExpensesChart({ data, currency, periodKey }: { data: { label: string; revenue: number; expenses: number }[]; currency: Currency; periodKey: string }) {
  const mobile = useMobilePeriodPicker();
  const viewportRef = useRef<HTMLDivElement>(null);
  useScrollToLatest(viewportRef, mobile, `${periodKey}:${data.length}`);
  const ticks = niceTicks(0, Math.max(0, ...data.flatMap(item => [item.revenue, item.expenses])), 4);
  return <div className={`analytics-mini-chart${mobile ? ' analytics-mini-chart--fixed-axis' : ''}`}>
    <div className="analytics-mini-chart__viewport" ref={viewportRef}><div className="analytics-mini-chart__plot" style={{ minWidth: mobile ? `max(100%, ${data.length * 64 + 58}px)` : '100%' }}>
      <ChartBar data={data} index="label" series={[{ key: 'revenue', label: 'Revenue', color: '#16845E' }, { key: 'expenses', label: 'Expenses', color: '#B64E5D' }]} showYAxis={!mobile} axisValueFormat={mobile ? value => compactMoney(value, currency) : undefined} showLegend={!mobile} mobileTapHold={mobile} currency={currency} title="Revenue and expenses" description="Recorded transactions" height={mobile ? 180 : 210} surface="light" bare total="none" valueFormat={value => money(Math.round(value * 100), currency)} />
    </div></div>{mobile && <FixedAxis ticks={ticks} format="money" currency={currency} bar height={180} />}
  </div>;
}
