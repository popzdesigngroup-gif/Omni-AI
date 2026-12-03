"use client";

import React, { useEffect, useRef, useState } from "react";
import { Maximize2, RefreshCw, Sparkles } from "lucide-react";
import { CATEGORY_META, type GraphEdge, type GraphNode, type NodeCategory } from "@/lib/graphData";

interface JarvisGraphProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  enabledCategories: Record<NodeCategory, boolean>;
  showLabels: boolean;
  holoEnabled: boolean;
  focusMode: boolean;
  reflexEnabled: boolean;
  motionPaused: boolean;
  activePulse: boolean;
  selectedNodeId: string | null;
  onSelectNode: (node: GraphNode | null) => void;
  onOpenNode: (node: GraphNode) => void;
}

export function JarvisGraph({
  nodes,
  edges,
  enabledCategories,
  showLabels,
  holoEnabled,
  focusMode,
  reflexEnabled,
  motionPaused,
  activePulse,
  selectedNodeId,
  onSelectNode,
  onOpenNode,
}: JarvisGraphProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoveredNode, setHoveredNode] = useState<{
    node: GraphNode;
    screenX: number;
    screenY: number;
  } | null>(null);
  const [clusterGlow, setClusterGlow] = useState(true);

  const simRef = useRef<{
    nodes: GraphNode[];
    edges: GraphEdge[];
    nodeMap: Map<string, GraphNode>;
    neighbors: Map<string, Set<string>>;
    panX: number;
    panY: number;
    zoom: number;
    draggingNode: GraphNode | null;
    panning: boolean;
    lastX: number;
    lastY: number;
    hoveredId: string | null;
    tick: number;
  }>({
    nodes: [],
    edges: [],
    nodeMap: new Map(),
    neighbors: new Map(),
    panX: 0,
    panY: 0,
    zoom: 1,
    draggingNode: null,
    panning: false,
    lastX: 0,
    lastY: 0,
    hoveredId: null,
    tick: 0,
  });

  // Sync incoming graph data while preserving positions for existing IDs
  useEffect(() => {
    const prevMap = simRef.current.nodeMap;
    const clonedNodes = nodes.map((n) => {
      const prev = prevMap.get(n.id);
      return prev
        ? { ...n, x: prev.x, y: prev.y, vx: prev.vx, vy: prev.vy }
        : { ...n };
    });
    const nodeMap = new Map(clonedNodes.map((n) => [n.id, n]));
    const neighbors = new Map<string, Set<string>>();
    for (const n of clonedNodes) neighbors.set(n.id, new Set());
    for (const e of edges) {
      neighbors.get(e.source)?.add(e.target);
      neighbors.get(e.target)?.add(e.source);
    }
    simRef.current.nodes = clonedNodes;
    simRef.current.edges = edges;
    simRef.current.nodeMap = nodeMap;
    simRef.current.neighbors = neighbors;
  }, [nodes, edges]);

  const resetView = () => {
    simRef.current.panX = 0;
    simRef.current.panY = 0;
    simRef.current.zoom = 1;
  };

  const reheatLayout = () => {
    for (const n of simRef.current.nodes) {
      if (n.id === "router:jarvis") continue;
      n.vx += (Math.random() - 0.5) * 3.5;
      n.vy += (Math.random() - 0.5) * 3.5;
    }
  };

  // Main animation + physics render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const step = () => {
      const state = simRef.current;
      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      // Offset center slightly left so the right-hand HUD column stays unobstructed
      const cx = width * 0.43 + state.panX;
      const cy = height * 0.49 + state.panY;

      state.tick += 1;
      const animateMotion = !motionPaused && !prefersReduced;

      // Light spring + repulsion physics when reflex is active
      if (animateMotion && reflexEnabled && state.nodes.length > 0) {
        const list = state.nodes;
        // Center attraction + mild ambient breathing
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          if (a === state.draggingNode) continue;
          if (a.id === "router:jarvis") {
            a.x *= 0.85;
            a.y *= 0.85;
            continue;
          }
          a.vx += -a.x * 0.00045;
          a.vy += -a.y * 0.00045;

          for (let j = i + 1; j < list.length; j++) {
            const b = list[j];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const distSq = dx * dx + dy * dy + 16;
            if (distSq < 9500) {
              const force = 26 / distSq;
              const fx = dx * force;
              const fy = dy * force;
              a.vx += fx;
              a.vy += fy;
              if (b !== state.draggingNode) {
                b.vx -= fx;
                b.vy -= fy;
              }
            }
          }
        }

        // Spring pull along edges
        for (const e of state.edges) {
          const s = state.nodeMap.get(e.source);
          const t = state.nodeMap.get(e.target);
          if (!s || !t) continue;
          const dx = t.x - s.x;
          const dy = t.y - s.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ideal = s.id === "router:jarvis" ? 132 : 84;
          const pull = (dist - ideal) * 0.0042;
          const px = (dx / dist) * pull;
          const py = (dy / dist) * pull;
          if (s !== state.draggingNode) {
            s.vx += px;
            s.vy += py;
          }
          if (t !== state.draggingNode) {
            t.vx -= px;
            t.vy -= py;
          }
        }

        // Integrate velocities with damping
        for (const n of list) {
          if (n === state.draggingNode) continue;
          n.vx *= 0.86;
          n.vy *= 0.86;
          n.x += n.vx;
          n.y += n.vy;
        }
      }

      // Clear background
      ctx.clearRect(0, 0, width, height);

      // Subtle holographic grid when HOLO is on
      if (holoEnabled) {
        ctx.save();
        ctx.strokeStyle = "rgba(56, 189, 248, 0.045)";
        ctx.lineWidth = 1;
        const stepGrid = 48 * state.zoom;
        const offX = cx % stepGrid;
        const offY = cy % stepGrid;
        for (let x = offX; x < width; x += stepGrid) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }
        for (let y = offY; y < height; y += stepGrid) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        ctx.restore();
      }

      const activeFocusId = state.hoveredId || selectedNodeId;
      const focusedNeighbors = activeFocusId ? state.neighbors.get(activeFocusId) : null;

      // Draw edges
      for (let ei = 0; ei < state.edges.length; ei++) {
        const e = state.edges[ei];
        const s = state.nodeMap.get(e.source);
        const t = state.nodeMap.get(e.target);
        if (!s || !t) continue;
        if (!enabledCategories[s.category] || !enabledCategories[t.category]) continue;

        const isHighlighted =
          activeFocusId && (s.id === activeFocusId || t.id === activeFocusId);
        const dimmed = (focusMode || Boolean(state.hoveredId)) && activeFocusId && !isHighlighted;

        const sx = cx + s.x * state.zoom;
        const sy = cy + s.y * state.zoom;
        const tx = cx + t.x * state.zoom;
        const ty = cy + t.y * state.zoom;

        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
        if (isHighlighted) {
          ctx.strokeStyle = "rgba(56, 189, 248, 0.72)";
          ctx.lineWidth = 1.4;
        } else if (dimmed) {
          ctx.strokeStyle = "rgba(100, 116, 139, 0.08)";
          ctx.lineWidth = 0.7;
        } else {
          ctx.strokeStyle = clusterGlow
            ? "rgba(56, 189, 248, 0.22)"
            : "rgba(148, 163, 184, 0.16)";
          ctx.lineWidth = 0.85;
        }
        ctx.stroke();

        // Animated energy pulse packets travelling along highlighted or active edges
        if (animateMotion && holoEnabled && (isHighlighted || activePulse || ei % 7 === 0)) {
          const speed = activePulse ? 0.025 : 0.009;
          const phase = ((state.tick * speed + ei * 0.17) % 1 + 1) % 1;
          const px = sx + (tx - sx) * phase;
          const py = sy + (ty - sy) * phase;
          ctx.beginPath();
          ctx.arc(px, py, isHighlighted ? 2.2 : 1.4, 0, Math.PI * 2);
          ctx.fillStyle = isHighlighted ? "#7dd3fc" : "rgba(52, 211, 153, 0.65)";
          ctx.fill();
        }
      }

      // Draw nodes
      for (const n of state.nodes) {
        if (!enabledCategories[n.category]) continue;
        const meta = CATEGORY_META[n.category];
        const x = cx + n.x * state.zoom;
        const y = cy + n.y * state.zoom;
        const isTarget = n.id === activeFocusId;
        const isNeighbor = Boolean(focusedNeighbors?.has(n.id));
        const dimmed =
          (focusMode || Boolean(state.hoveredId)) &&
          activeFocusId &&
          !isTarget &&
          !isNeighbor;

        const r = (isTarget ? n.radius * 1.38 : n.radius) * Math.max(0.75, Math.min(state.zoom, 1.45));

        if (clusterGlow && !dimmed) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
          const grad = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2.2);
          grad.addColorStop(0, meta.glow);
          grad.addColorStop(1, "transparent");
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.restore();
        }

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = dimmed ? "rgba(71, 85, 105, 0.35)" : meta.color;
        ctx.fill();

        if (isTarget || isNeighbor) {
          ctx.lineWidth = isTarget ? 2.2 : 1.2;
          ctx.strokeStyle = "#f8fafc";
          ctx.stroke();
        }

        // Labels (EYES toggle or hovered/selected/major hubs)
        const shouldDrawLabel =
          !dimmed &&
          (isTarget ||
            isNeighbor ||
            (showLabels && (n.category === "Router" || n.category === "Concepts" || n.category === "Suites" || state.zoom > 1.15)));

        if (shouldDrawLabel) {
          ctx.font = isTarget ? "600 12px ui-sans-serif, system-ui" : "500 10.5px ui-sans-serif, system-ui";
          ctx.textAlign = "center";
          ctx.fillStyle = isTarget ? "#f8fafc" : "rgba(226, 232, 240, 0.85)";
          ctx.fillText(n.label, x, y + r + 13);
        }
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [enabledCategories, showLabels, holoEnabled, focusMode, reflexEnabled, motionPaused, activePulse, selectedNodeId, clusterGlow]);

  const hitTest = (clientX: number, clientY: number): { node: GraphNode | null; sx: number; sy: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { node: null, sx: 0, sy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const state = simRef.current;
    const cx = rect.width * 0.43 + state.panX;
    const cy = rect.height * 0.49 + state.panY;

    let closest: GraphNode | null = null;
    let bestDist = Infinity;
    for (const n of state.nodes) {
      if (!enabledCategories[n.category]) continue;
      const nx = cx + n.x * state.zoom;
      const ny = cy + n.y * state.zoom;
      const d = Math.hypot(sx - nx, sy - ny);
      const hitRadius = Math.max(14, n.radius * state.zoom + 6);
      if (d <= hitRadius && d < bestDist) {
        closest = n;
        bestDist = d;
      }
    }
    return { node: closest, sx, sy };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { node } = hitTest(e.clientX, e.clientY);
    simRef.current.lastX = e.clientX;
    simRef.current.lastY = e.clientY;
    if (node) {
      simRef.current.draggingNode = node;
      onSelectNode(node);
    } else {
      simRef.current.panning = true;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const state = simRef.current;
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    state.lastX = e.clientX;
    state.lastY = e.clientY;

    if (state.draggingNode) {
      state.draggingNode.x += dx / state.zoom;
      state.draggingNode.y += dy / state.zoom;
      state.draggingNode.vx = 0;
      state.draggingNode.vy = 0;
      return;
    }

    if (state.panning) {
      state.panX += dx;
      state.panY += dy;
      return;
    }

    const { node, sx, sy } = hitTest(e.clientX, e.clientY);
    state.hoveredId = node?.id ?? null;
    if (node) {
      setHoveredNode({ node, screenX: sx, screenY: sy });
    } else {
      setHoveredNode(null);
    }
  };

  const handlePointerUp = () => {
    simRef.current.draggingNode = null;
    simRef.current.panning = false;
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { node } = hitTest(e.clientX, e.clientY);
    if (node) onOpenNode(node);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    simRef.current.zoom = Math.max(0.45, Math.min(2.6, simRef.current.zoom * factor));
  };

  return (
    <div className="jarvis-graph-stage">
      {/* Top-center floating controls matching reference HUD */}
      <div className="jarvis-graph-toolbar" role="toolbar" aria-label="Neural graph controls">
        <button type="button" className="jarvis-mini-pill" onClick={resetView}>
          <Maximize2 size={13} aria-hidden="true" />
          <span>Fit</span>
        </button>
        <button
          type="button"
          className={`jarvis-mini-pill ${clusterGlow ? "is-active" : ""}`}
          onClick={() => setClusterGlow((v) => !v)}
          aria-pressed={clusterGlow}
          title="Toggle neural glow"
        >
          <Sparkles size={13} aria-hidden="true" />
          <span>Glow</span>
        </button>
        <button
          type="button"
          className="jarvis-mini-pill"
          onClick={reheatLayout}
          title="Re-energize graph physics"
        >
          <RefreshCw size={13} aria-hidden="true" />
          <span>Pulse</span>
        </button>
      </div>

      <canvas
        ref={canvasRef}
        className="jarvis-graph-canvas"
        aria-label="Interactive OmniAI neural knowledge graph. Click a node to inspect or double-click to open its workspace."
        style={{ cursor: hoveredNode ? "pointer" : "grab" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          simRef.current.hoveredId = null;
          simRef.current.draggingNode = null;
          simRef.current.panning = false;
          setHoveredNode(null);
        }}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
      />

      {hoveredNode && (
        <div
          className="jarvis-node-tooltip"
          style={{
            left: `${Math.min(hoveredNode.screenX + 14, 720)}px`,
            top: `${Math.max(hoveredNode.screenY - 12, 16)}px`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginBottom: "0.2rem" }}>
            <span
              className="jarvis-dot"
              style={{ backgroundColor: CATEGORY_META[hoveredNode.node.category].color }}
            />
            <strong>{hoveredNode.node.label}</strong>
          </div>
          <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
            {hoveredNode.node.category}
            {hoveredNode.node.subtitle ? ` • ${hoveredNode.node.subtitle}` : ""}
          </div>
          {hoveredNode.node.href && (
            <div style={{ fontSize: "0.72rem", color: "#38bdf8", marginTop: "0.25rem" }}>
              Double-click to open workspace →
            </div>
          )}
        </div>
      )}
    </div>
  );
}
