'use client';
import { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { mobiusPoint, mobiusNormal, rotate, project, type Vec3 } from '@/lib/mobius';
import { useResolvedTheme } from '@/lib/theme';

export interface MemoryNode {
  id: string;
  /** 0..1 position through the patient's history. */
  t: number;
  /** -1 patient-reported … +1 clinician-observed. */
  stance: number;
  label: string;
  kind?: 'symptom' | 'measurement' | 'medication' | 'escalation' | 'note'
         | 'said' | 'replied' | 'action' | 'appointment';
  significance?: number;
}

export interface MemoryEdge {
  from: string;
  to: string;
  relation: 'recurrence_of' | 'worsening_of' | 'related_to' | 'overrode' | 'confirmed';
}

type RGB = [number, number, number];

/*
 * Colour is the *sort* of event; position is when and from whose account.
 *
 * said/replied are deliberately close to neutral: conversation is the connective tissue of
 * the record and should not out-shout a measurement or an escalation. `action` is what Iris
 * itself did — the stream that was never persisted until the tool-record fix, and the one
 * the whole Eve argument rests on, so it gets its own colour rather than hiding in 'note'.
 */
const KIND: Record<string, RGB> = {
  symptom: [212, 119, 107],
  measurement: [232, 120, 58],
  medication: [107, 155, 210],
  escalation: [212, 60, 50],
  appointment: [150, 130, 200],
  action: [110, 180, 150],
  said: [150, 148, 145],
  replied: [120, 118, 116],
  note: [125, 125, 125],
};

const REL_STRENGTH: Record<string, number> = {
  worsening_of: 1.0,
  recurrence_of: 0.7,
  overrode: 0.8,
  confirmed: 0.5,
  related_to: 0.28,
};

/** Patient-reported edge → clinician-observed edge. Only shows once a dot has context. */
const STANCE_LOW: RGB = [214, 108, 92];
const STANCE_HIGH: RGB = [92, 142, 208];
/**
 * A dot with nothing attached to it is just grid.
 *
 * Two values, because the surface is drawn with alpha over the page. Mid-grey at low alpha
 * reads on black and disappears on warm white, so the light theme needs a darker ink and a
 * little more of it — otherwise the whole lattice washes out.
 */
const NEUTRAL_ON_DARK: RGB = [128, 125, 122];
const NEUTRAL_ON_LIGHT: RGB = [88, 84, 80];

/** Traversal head — sweeps around u while drifting across v. */
const SWEEP_SPEED = 0.42;   // radians/sec around the loop
const SWEEP_DRIFT = 0.55;   // rad/sec of the v oscillation
const SWEEP_REACH = 0.46;   // world-space radius of the lit wake

const U_STEPS = 132;
const V_STEPS = 8;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: RGB, b: RGB, t: number): RGB =>
  [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function shortArc(a: number, b: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const dist2 = (a: Vec3, b: Vec3) =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

interface Lattice {
  u: number; v: number;
  /** On the strip's single boundary curve. */
  edge: boolean;
  base: Vec3;        // untransformed surface position
  normal: Vec3;
  tint: RGB;         // stance colour at this point
  activation: number; // 0..1 from nodes and edge paths
  accent: RGB | null; // colour bleed from whatever activated it
  nodeId: string | null;
}

/**
 * Patient memory as a dot field wrapped onto a Möbius strip.
 *
 * The surface is sampled as a lattice rather than drawn as a shaded ribbon, so it speaks
 * the same visual language as the rest of Iris: a pale grid of inactive dots, structure
 * emerging only where dots light up. Memory nodes activate the dots around them; edges are
 * trails of activated dots along the surface rather than strokes through space. Nothing is
 * a line.
 *
 * Activation is static — it depends only on the graph — so it is computed once and the
 * per-frame cost is just projection.
 */
export function MemorySurface({
  nodes,
  edges = [],
  onSelect,
  height = 460,
}: {
  nodes: MemoryNode[];
  edges?: MemoryEdge[];
  onSelect?: (n: MemoryNode) => void;
  height?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useResolvedTheme();
  const [hover, setHover] = useState<string | null>(null);
  const rot = useRef({ ax: -0.62, ay: 0.55 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const spin = useRef(true);
  const hits = useRef<Array<{ id: string; x: number; y: number; r: number }>>([]);

  // ── build the lattice and bake activation ───────────────────────────────────
  const lattice = useMemo<Lattice[]>(() => {
    const pts: Lattice[] = [];
    for (let i = 0; i < U_STEPS; i++) {
      const u = (i / U_STEPS) * Math.PI * 2;
      for (let j = 0; j <= V_STEPS; j++) {
        const v = -1 + (j / V_STEPS) * 2;
        // v·cos(u/2) is continuous around the seam; plain v tears, because the surface
        // identifies (2π, v) with (0, −v).
        const stance = (v * Math.cos(u / 2) + 1) / 2;
        pts.push({
          u, v,
          // |v| = 1 is the boundary. A Möbius strip has exactly ONE such curve: it runs
          // the loop twice before closing, which is the property that makes the surface
          // what it is — and the thing that makes it legible as a Möbius rather than a
          // stack of rings.
          edge: j === 0 || j === V_STEPS,
          base: mobiusPoint(u, v),
          normal: mobiusNormal(u, v),
          tint: mix(STANCE_LOW, STANCE_HIGH, stance),
          activation: 0,
          accent: null,
          nodeId: null,
        });
      }
    }

    const uvOf = (n: MemoryNode) => ({
      u: n.t * Math.PI * 2,
      v: Math.max(-1, Math.min(1, n.stance)),
    });

    // Nodes light the dots nearest them; the closest dot becomes the node itself.
    for (const n of nodes) {
      const { u, v } = uvOf(n);
      const p = mobiusPoint(u, v);
      const rgb = KIND[n.kind || 'note'];
      const reach = 0.16 + (n.significance ?? 0.5) * 0.14;
      let best = -1, bestD = Infinity;
      pts.forEach((pt, idx) => {
        const d2 = dist2(pt.base, p);
        if (d2 < bestD) { bestD = d2; best = idx; }
        const fall = Math.max(0, 1 - Math.sqrt(d2) / reach);
        if (fall > 0) {
          const a = fall ** 1.6;
          if (a > pt.activation) { pt.activation = a; pt.accent = rgb; }
        }
      });
      if (best >= 0) {
        pts[best].nodeId = n.id;
        pts[best].activation = 1;
        pts[best].accent = rgb;
      }
    }

    // Edges become trails: sample the path across the surface, light dots near it.
    const byId = new Map(nodes.map(n => [n.id, n]));
    for (const e of edges) {
      const A = byId.get(e.from), B = byId.get(e.to);
      if (!A || !B) continue;
      const a = uvOf(A), b = uvOf(B);
      const du = shortArc(a.u, b.u);
      const strength = REL_STRENGTH[e.relation] ?? 0.3;
      const rgb = e.relation === 'worsening_of' ? KIND.symptom
                : e.relation === 'overrode' ? KIND.medication
                : KIND.measurement;

      const STEPS = 34;
      for (let s = 0; s <= STEPS; s++) {
        const k = s / STEPS;
        const p = mobiusPoint(a.u + du * k, lerp(a.v, b.v, k));
        for (const pt of pts) {
          const d = Math.sqrt(dist2(pt.base, p));
          const fall = Math.max(0, 1 - d / 0.075);
          if (fall <= 0) continue;
          const a2 = fall ** 1.8 * strength * 0.75;
          if (a2 > pt.activation) { pt.activation = a2; pt.accent = rgb; }
        }
      }
    }

    return pts;
  }, [nodes, edges]);

  const latticeRef = useRef(lattice); latticeRef.current = lattice;
  // Eased per-dot brightness. Kept outside React so the loop can mutate it freely;
  // resized whenever the lattice is rebuilt.
  const live = useRef<Float32Array>(new Float32Array(0));
  if (live.current.length !== lattice.length) live.current = new Float32Array(lattice.length);
  const hoverRef = useRef(hover); hoverRef.current = hover;
  const nodesRef = useRef(nodes); nodesRef.current = nodes;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0, W = 0, H = 0, scale = 1, clock = 0;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const light = theme === 'light';
    const neutral = light ? NEUTRAL_ON_LIGHT : NEUTRAL_ON_DARK;
    // Dark ink on warm white needs less alpha to read than pale ink on black.
    const inkGain = light ? 0.82 : 1;

    function resize() {
      const r = canvas!.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = r.width; H = r.height;
      canvas!.width = Math.max(1, W * dpr);
      canvas!.height = Math.max(1, H * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      scale = Math.min(W, H) * 0.34;
    }

    function frame() {
      if (spin.current && !drag.current && !reduced) rot.current.ay += 0.0022;
      clock += reduced ? 0.004 : 0.016;
      ctx!.clearRect(0, 0, W, H);
      const { ax, ay } = rot.current;

      // Traversal head: around the loop, drifting across the stance axis. Passing over a
      // dot wakes it; the wake decays behind, so the surface reads as being read.
      const uHead = clock * SWEEP_SPEED;
      const vHead = Math.sin(clock * SWEEP_DRIFT);
      const head = mobiusPoint(uHead % (Math.PI * 2), vHead);

      // Dots grow with the surface — a fixed pixel radius dissolves on a wide canvas.
      const dotScale = scale / 150;
      const L = latticeRef.current;
      const lv = live.current;

      const drawn = L.map((pt, i) => {
        const w = rotate(pt.base, ax, ay);
        const n = rotate(pt.normal, ax, ay);
        const d = Math.sqrt(dist2(pt.base, head));
        const sweep = Math.max(0, 1 - d / SWEEP_REACH) ** 2.2;
        // Context wins; the sweep only ever adds.
        const target = Math.min(1, pt.activation + sweep * 0.85);
        lv[i] += (target - lv[i]) * (reduced ? 0.05 : 0.13);
        return { pt, i, w, n, p: project(w, W, H, scale), facing: Math.abs(n.z), a: lv[i] };
      });
      drawn.sort((a, b) => a.w.z - b.w.z);

      hits.current = [];

      for (const { pt, w, p, facing, a } of drawn) {
        const depth = (w.z + 1.45) / 2.9;
        const isHover = pt.nodeId && hoverRef.current === pt.nodeId;
        // The boundary is drawn heavier so the single edge is traceable by eye. Follow
        // it and you pass every moment twice — once as reported, once as observed.
        const edgeBoost = pt.edge ? 1.85 : 1;
        const edgeAlpha = pt.edge ? 0.22 : 0;

        // Dots facing the viewer catch the light; edge-on dots recede. Gives the field
        // a sense of curvature that uniform dots never have.
        const spec = Math.pow(facing, 3) * 0.35;
        const r = (1.9 + a * 4.8 + facing * 1.1) * edgeBoost * dotScale * p.f * (isHover ? 1.8 : 1);
        const alpha = (0.17 + edgeAlpha + facing * 0.20 + spec + a * 0.62)
          * (0.45 + depth * 0.55) * inkGain;

        // Grey until something gives it meaning.
        const ctxColor = pt.accent ?? pt.tint;
        const rgb = mix(neutral, ctxColor, Math.min(1, a * 1.8));


        if (a > 0.5) {
          const g = ctx!.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 5);
          g.addColorStop(0, `rgba(${rgb[0]|0},${rgb[1]|0},${rgb[2]|0},${(0.20 * depth * a).toFixed(3)})`);
          g.addColorStop(1, `rgba(${rgb[0]|0},${rgb[1]|0},${rgb[2]|0},0)`);
          ctx!.fillStyle = g;
          ctx!.beginPath(); ctx!.arc(p.x, p.y, r * 5, 0, Math.PI * 2); ctx!.fill();
        }
        if (pt.nodeId) hits.current.push({ id: pt.nodeId, x: p.x, y: p.y, r: Math.max(r * 2.2, 11) });

        ctx!.beginPath();
        ctx!.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx!.fillStyle = `rgba(${rgb[0]|0},${rgb[1]|0},${rgb[2]|0},${alpha.toFixed(3)})`;
        ctx!.fill();
      }

      const hv = hoverRef.current;
      if (hv) {
        const h = hits.current.find(x => x.id === hv);
        const n = nodesRef.current.find(x => x.id === hv);
        if (h && n) {
          ctx!.font = '500 11px system-ui, sans-serif';
          ctx!.textAlign = 'center';
          const tw = ctx!.measureText(n.label).width;
          ctx!.fillStyle = 'rgba(20,20,20,0.82)';
          ctx!.beginPath();
          // @ts-ignore widely supported
          ctx!.roundRect(h.x - tw / 2 - 8, h.y - 34, tw + 16, 20, 10);
          ctx!.fill();
          ctx!.fillStyle = 'rgba(255,255,255,0.94)';
          ctx!.fillText(n.label, h.x, h.y - 20);
        }
      }

      raf = requestAnimationFrame(frame);
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
    // Depend on the tuning constants so editing them actually restarts the loop. With an
    // empty dep array, Fast Refresh swaps the module but leaves the running rAF closure
    // holding the previous values — the file changes and the pixels don't.
  }, [U_STEPS, V_STEPS, SWEEP_REACH, SWEEP_SPEED, SWEEP_DRIFT, theme]);

  const pick = useCallback((e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let best: string | null = null, bd = Infinity;
    for (const h of hits.current) {
      const d = Math.hypot(h.x - x, h.y - y);
      if (d < h.r && d < bd) { bd = d; best = h.id; }
    }
    return best;
  }, []);

  return (
    <canvas
      ref={ref}
      style={{ width: '100%', height, touchAction: 'none', cursor: hover ? 'pointer' : 'grab' }}
      onMouseDown={e => { drag.current = { x: e.clientX, y: e.clientY }; spin.current = false; }}
      onMouseUp={() => { drag.current = null; }}
      onMouseLeave={() => { drag.current = null; setHover(null); }}
      onMouseMove={e => {
        if (drag.current) {
          const k = 3.2 / Math.max(240, ref.current!.clientWidth);
          rot.current.ay += (e.clientX - drag.current.x) * k;
          rot.current.ax += (e.clientY - drag.current.y) * k;
          drag.current = { x: e.clientX, y: e.clientY };
          return;
        }
        setHover(pick(e));
      }}
      onClick={e => {
        const id = pick(e);
        if (!id) { spin.current = !spin.current; return; }
        const n = nodes.find(m => m.id === id);
        if (n) onSelect?.(n);
      }}
    />
  );
}
