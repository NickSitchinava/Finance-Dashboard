import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

type Axis = 'x' | 'y' | 'z' | 'r' | 'p';
type Pose = Record<Axis, number>;
type Vec = { x: number; y: number };
type DeckCard = Pose & {
  el: HTMLDivElement | null;
  shade: HTMLDivElement | null;
  index: number;
  pos: number;
  from: number;
  hold: number;
  nudge: number;
  phase: 'rest' | 'exit' | 'enter' | 'drag';
  dir: Vec;
  tilt: number;
  top: number;
  under: boolean;
  v: Pose;
};
type Drag = {
  id: number;
  index: number;
  startX: number;
  startY: number;
  active: boolean;
  samples: { x: number; y: number; t: number }[];
};
type StackApi = { next: () => void; prev: () => void; goTo: (index: number) => void };

const AXES: Axis[] = ['x', 'y', 'z', 'r', 'p'];
const VISIBLE = 4;
const GAP = 16;
const DEPTH = 50;
const BOUNCE = 0.35;
const SPEED = 1;
const STEP = 1 / 240;
const TAU = Math.PI * 2;
const DOWN: Vec = { x: 0, y: 1 };
const RIGHT: Vec = { x: 1, y: 0 };
const LEFT: Vec = { x: -1, y: 0 };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function InvoiceKpiStack({ cards, labels }: { cards: ReactNode[]; labels: string[] }) {
  const count = cards.length;
  const rootRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadeRefs = useRef<(HTMLDivElement | null)[]>([]);
  const apiRef = useRef<StackApi | null>(null);
  const [front, setFront] = useState(0);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !count) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const deck: DeckCard[] = Array.from({ length: count }, (_, index) => ({
      el: slotRefs.current[index], shade: shadeRefs.current[index], index,
      pos: index, from: index, hold: 0, nudge: 0, phase: 'rest',
      dir: DOWN, tilt: 0, top: 0, under: false,
      x: 0, y: 0, z: 0, r: 0, p: 0,
      v: { x: 0, y: 0, z: 0, r: 0, p: 0 },
    }));
    const state = {
      order: deck.map(card => card.index),
      raf: 0, last: 0, queue: [] as number[], layers: 0,
      drag: null as Drag | null, dragged: false,
    };

    const slot = (position: number): Pose => {
      const q = Math.min(position, VISIBLE);
      return { x: 0, y: -q * GAP, z: -q * DEPTH, r: 0, p: q };
    };
    const clearance = (dir: Vec) => Math.abs(dir.x) * root.clientWidth + Math.abs(dir.y) * root.clientHeight + 12;
    const targetOf = (card: DeckCard, time: number): Pose => {
      if (card.phase === 'exit') {
        const base = slot(0);
        const reach = clearance(card.dir) * 1.3;
        return { x: base.x + card.dir.x * reach, y: base.y + card.dir.y * reach, z: base.z, r: card.tilt, p: 0 };
      }
      if (card.phase === 'enter') {
        const base = slot(0);
        return { x: base.x, y: base.y + clearance(DOWN) * 1.3, z: base.z, r: 0, p: card.p };
      }
      const position = (time < card.hold ? card.from : card.pos) + card.nudge;
      return slot(Math.max(0, position));
    };
    const write = (card: DeckCard) => {
      const { el, shade } = card;
      if (!el) return;
      el.style.transform = `translate3d(${card.x.toFixed(2)}px, ${card.y.toFixed(2)}px, ${card.z.toFixed(2)}px) rotate(${card.r.toFixed(3)}deg)`;
      el.style.zIndex = String(card.top ? 1000 + card.top : card.under ? 1 : 10 + (count - card.pos) * 2);
      const fade = clamp(VISIBLE - card.p, 0, 1);
      el.style.opacity = fade < 1 ? fade.toFixed(3) : '';
      el.style.visibility = fade <= 0.001 ? 'hidden' : '';
      el.style.pointerEvents = fade > 0.001 && card.phase !== 'exit' && card.phase !== 'enter' ? 'auto' : 'none';
      el.style.cursor = card.phase === 'drag' ? 'grabbing' : card.pos > 0 ? 'pointer' : 'grab';
      if (shade) shade.style.opacity = (Math.min(0.6, card.p * 0.07)).toFixed(3);
      if (card.pos === 0) el.setAttribute('data-top', '');
      else el.removeAttribute('data-top');
    };
    const integrate = (card: DeckCard, target: Pose, omega: number, zeta: number, dt: number) => {
      const k = omega * omega;
      const d = 2 * zeta * omega;
      const steps = Math.max(1, Math.ceil(dt / STEP));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        for (const axis of AXES) {
          const velocity = card.v[axis] + (k * (target[axis] - card[axis]) - d * card.v[axis]) * h;
          card.v[axis] = velocity;
          card[axis] += velocity * h;
        }
      }
    };
    const frame = (time: number) => {
      state.raf = 0;
      const dt = state.last ? Math.min(0.05, (time - state.last) / 1000) : 1 / 60;
      state.last = time;
      const restOmega = TAU * 1.7 * SPEED;
      const restZeta = reduceMotion ? 1 : 1 - 0.72 * BOUNCE;
      const exitOmega = TAU * 1.9 * SPEED;
      let busy = false;
      for (const card of deck) {
        if (card.phase === 'drag') { busy = true; write(card); continue; }
        const target = targetOf(card, time);
        const moving = card.phase === 'exit' || card.phase === 'enter';
        integrate(card, target, moving ? exitOmega : restOmega, moving ? 1 : restZeta, dt);
        if (card.phase === 'exit') {
          const base = slot(0);
          const travelled = (card.x - base.x) * card.dir.x + (card.y - base.y) * card.dir.y;
          if (travelled >= clearance(card.dir)) { card.phase = 'rest'; card.top = 0; card.hold = 0; }
        } else if (card.phase === 'enter') {
          const base = slot(0);
          if (card.y - base.y >= clearance(DOWN)) { card.phase = 'rest'; card.under = false; card.hold = 0; }
        }
        if (card.hold > time || card.phase !== 'rest') busy = true;
        for (const axis of AXES) {
          const limit = axis === 'p' ? 0.001 : 0.02;
          if (Math.abs(target[axis] - card[axis]) > limit || Math.abs(card.v[axis]) > limit) busy = true;
        }
        write(card);
      }
      if (busy) state.raf = requestAnimationFrame(frame);
      else {
        state.last = 0;
        for (const card of deck) if (card.top && card.phase === 'rest') card.top = 0;
      }
    };
    const wake = () => { if (!state.raf) state.raf = requestAnimationFrame(frame); };
    const settleOrder = (time: number, stagger: number) => {
      state.order.forEach((index, position) => {
        const card = deck[index];
        if (card.pos === position) return;
        card.from = card.pos;
        card.pos = position;
        card.hold = time + position * stagger;
      });
    };
    const shift = (direction: number, options: { dir?: Vec; tilt?: number; velocity?: Vec } = {}) => {
      if (count < 2) return;
      const time = performance.now();
      const stagger = 50 / SPEED;
      if (direction > 0) {
        const first = deck[state.order[0]];
        state.order = [...state.order.slice(1), first.index];
        settleOrder(time, stagger);
        first.phase = 'exit'; first.dir = options.dir ?? RIGHT;
        first.tilt = options.tilt ?? first.dir.x * 9; first.top = ++state.layers;
        first.under = false; first.nudge = 0; first.hold = 0;
        if (options.velocity) { first.v.x = options.velocity.x; first.v.y = options.velocity.y; }
      } else {
        const last = deck[state.order[count - 1]];
        state.order = [last.index, ...state.order.slice(0, count - 1)];
        settleOrder(time, stagger);
        last.phase = 'enter'; last.top = 0; last.under = true;
        last.nudge = 0; last.hold = 0;
      }
      for (const card of deck) if (card.phase === 'rest') card.nudge = 0;
      setFront(state.order[0]);
      wake();
    };
    const goTo = (position: number) => {
      state.queue.forEach(clearTimeout);
      state.queue = [];
      for (let i = 0; i < position; i++) {
        state.queue.push(window.setTimeout(() => shift(1, { dir: i % 2 === 0 ? RIGHT : LEFT }), i * 110 / SPEED));
      }
    };
    const onDown = (event: PointerEvent) => {
      state.dragged = false;
      if (event.button > 0 || count < 2) return;
      const target = (event.target as Element | null)?.closest?.('[data-swap-index]');
      if (!target || !root.contains(target)) return;
      const index = Number(target.getAttribute('data-swap-index'));
      if (index !== state.order[0] || deck[index].phase !== 'rest') return;
      state.drag = { id: event.pointerId, index, startX: event.clientX, startY: event.clientY, active: false, samples: [] };
    };
    const onMove = (event: PointerEvent) => {
      const drag = state.drag;
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.active) {
        if (Math.hypot(dx, dy) < 5 || (event.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx) * 1.3)) return;
        drag.active = true; state.dragged = true;
        const card = deck[drag.index];
        card.phase = 'drag'; card.v = { x: 0, y: 0, z: 0, r: 0, p: 0 };
        root.setPointerCapture?.(event.pointerId);
      }
      const card = deck[drag.index];
      const base = slot(0);
      card.x = base.x + dx; card.y = base.y + dy; card.z = base.z;
      card.r = clamp(dx * 0.035, -9, 9); card.p = 0;
      const time = performance.now();
      drag.samples.push({ x: card.x, y: card.y, t: time });
      while (drag.samples.length > 2 && time - drag.samples[0].t > 90) drag.samples.shift();
      const progress = clamp(Math.hypot(dx, dy) / (Math.min(root.clientWidth, root.clientHeight) * 0.3), 0, 1);
      const next = deck[state.order[1]];
      if (next && next.phase === 'rest') next.nudge = -0.22 * progress;
      wake();
    };
    const onUp = (event: PointerEvent) => {
      const drag = state.drag;
      if (!drag || drag.id !== event.pointerId) return;
      state.drag = null;
      if (!drag.active) return;
      if (root.hasPointerCapture?.(event.pointerId)) root.releasePointerCapture(event.pointerId);
      const card = deck[drag.index];
      const first = drag.samples[0];
      const last = drag.samples.at(-1);
      const span = first && last ? Math.max(0.016, (last.t - first.t) / 1000) : 1;
      const velocity = first && last && first !== last ? { x: (last.x - first.x) / span, y: (last.y - first.y) / span } : { x: 0, y: 0 };
      const offset = { x: card.x, y: card.y };
      const distance = Math.hypot(offset.x, offset.y);
      const fling = Math.hypot(velocity.x, velocity.y);
      const next = deck[state.order[1]];
      if (next) next.nudge = 0;
      if (event.type !== 'pointercancel' && (distance > Math.min(root.clientWidth, root.clientHeight) * 0.3 || fling > 700)) {
        const aim = { x: offset.x + velocity.x * 0.12, y: offset.y + velocity.y * 0.12 };
        const length = Math.hypot(aim.x, aim.y) || 1;
        card.phase = 'rest';
        shift(1, { dir: { x: aim.x / length, y: aim.y / length }, tilt: card.r, velocity });
      } else {
        card.phase = 'rest'; card.v.x = velocity.x; card.v.y = velocity.y;
        wake();
      }
    };
    const onClick = (event: MouseEvent) => {
      if (state.dragged) { state.dragged = false; return; }
      const target = (event.target as Element | null)?.closest?.('[data-swap-index]');
      if (!target || !root.contains(target)) return;
      const position = state.order.indexOf(Number(target.getAttribute('data-swap-index')));
      if (position > 0) goTo(position);
    };
    apiRef.current = {
      next: () => shift(1),
      prev: () => shift(-1),
      goTo: index => { const position = state.order.indexOf(index); if (position > 0) goTo(position); },
    };
    for (const card of deck) { Object.assign(card, slot(card.pos)); write(card); }
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointercancel', onUp);
    root.addEventListener('click', onClick);
    return () => {
      cancelAnimationFrame(state.raf);
      state.queue.forEach(clearTimeout);
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointercancel', onUp);
      root.removeEventListener('click', onClick);
      apiRef.current = null;
    };
  }, [count]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); apiRef.current?.next(); }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); apiRef.current?.prev(); }
  };

  return <div className="invoice-kpi-stack-wrap">
    <div ref={rootRef} className="invoice-kpi-stack" role="group" aria-label="Invoice summary cards" tabIndex={0} onKeyDown={onKeyDown}>
      {cards.map((card, index) => <div key={index} ref={node => { slotRefs.current[index] = node; }} className="invoice-kpi-stack-card" data-swap-index={index} aria-hidden={front !== index}>
        <div className="invoice-kpi-stack-face">
          {card}
          <div ref={node => { shadeRefs.current[index] = node; }} className="invoice-kpi-stack-shade" />
        </div>
      </div>)}
    </div>
    <div className="invoice-kpi-dots" role="group" aria-label="Choose invoice summary card">
      {labels.map((label, index) => <button key={label} type="button" aria-label={`Show ${label}`} aria-current={front === index ? 'true' : undefined} onClick={() => apiRef.current?.goTo(index)} />)}
    </div>
  </div>;
}
