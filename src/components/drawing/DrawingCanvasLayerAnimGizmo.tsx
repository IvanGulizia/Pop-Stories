import React, { useRef, useState } from 'react';
import { EntityPivot, LayerKeyframe } from '../../types';
import {
  ADVANCED_TIMELINE_VIEWBOX_SIZE,
  EvaluatedLayerPose,
  LayerBoundsBox,
  inverseTransformPointByPose,
  reanchorPoseForLayerPivotChange,
  transformPointByPose,
} from '../../utils/physics/advancedTimelineSolver';

type ScaleHandleId =
  | 'scale_nw'
  | 'scale_n'
  | 'scale_ne'
  | 'scale_e'
  | 'scale_se'
  | 'scale_s'
  | 'scale_sw'
  | 'scale_w';

type GizmoDragMode = 'move' | 'rotate' | 'pivot' | ScaleHandleId;

interface DragSnapshot {
  mode: GizmoDragMode;
  startSvg: { x: number; y: number };
  startPose: EvaluatedLayerPose;
  startPointerAngleDeg: number;
  box: LayerBoundsBox;
}

interface DrawingCanvasLayerAnimGizmoProps {
  layerId: string;
  bounds: LayerBoundsBox | null;
  pose: EvaluatedLayerPose;
  showAnimPivot?: boolean;
  getSVGCoordinates: (e: React.PointerEvent<any> | PointerEvent) => { x: number; y: number };
  onPoseChange: (patch: Partial<LayerKeyframe>, commitHistory: boolean) => void;
}

const SCALE_HANDLE_DEFS: {
  id: ScaleHandleId;
  hx: -1 | 0 | 1;
  hy: -1 | 0 | 1;
  cursor: string;
}[] = [
  { id: 'scale_nw', hx: -1, hy: -1, cursor: 'cursor-nwse-resize' },
  { id: 'scale_n', hx: 0, hy: -1, cursor: 'cursor-ns-resize' },
  { id: 'scale_ne', hx: 1, hy: -1, cursor: 'cursor-nesw-resize' },
  { id: 'scale_e', hx: 1, hy: 0, cursor: 'cursor-ew-resize' },
  { id: 'scale_se', hx: 1, hy: 1, cursor: 'cursor-nwse-resize' },
  { id: 'scale_s', hx: 0, hy: 1, cursor: 'cursor-ns-resize' },
  { id: 'scale_sw', hx: -1, hy: 1, cursor: 'cursor-nesw-resize' },
  { id: 'scale_w', hx: -1, hy: 0, cursor: 'cursor-ew-resize' },
];

export const DrawingCanvasLayerAnimGizmo: React.FC<DrawingCanvasLayerAnimGizmoProps> = ({
  bounds,
  pose,
  showAnimPivot = false,
  getSVGCoordinates,
  onPoseChange,
}) => {
  const [activeMode, setActiveMode] = useState<GizmoDragMode | null>(null);
  const dragRef = useRef<DragSnapshot | null>(null);
  const lastPatchRef = useRef<Partial<LayerKeyframe> | null>(null);

  const box: LayerBoundsBox = bounds || {
    x: 70,
    y: 70,
    width: 60,
    height: 60,
    centerX: 100,
    centerY: 100,
  };

  const pad = 3;
  const rx = box.x - pad;
  const ry = box.y - pad;
  const rw = box.width + pad * 2;
  const rh = box.height + pad * 2;

  const px = (pose.pivot?.x ?? 0.5) * ADVANCED_TIMELINE_VIEWBOX_SIZE;
  const py = (pose.pivot?.y ?? 0.5) * ADVANCED_TIMELINE_VIEWBOX_SIZE;
  const worldPivotX = px + pose.x;
  const worldPivotY = py + pose.y;

  const computePatchFromPointer = (
    snap: DragSnapshot,
    pt: { x: number; y: number },
    shiftKey: boolean,
    altKey: boolean
  ): Partial<LayerKeyframe> => {
    const { mode, startSvg, startPose, startPointerAngleDeg, box: sBox } = snap;
    const spx = (startPose.pivot?.x ?? 0.5) * ADVANCED_TIMELINE_VIEWBOX_SIZE;
    const spy = (startPose.pivot?.y ?? 0.5) * ADVANCED_TIMELINE_VIEWBOX_SIZE;
    const wPx = spx + startPose.x;
    const wPy = spy + startPose.y;

    if (mode === 'move') {
      let dx = pt.x - startSvg.x;
      let dy = pt.y - startSvg.y;
      if (shiftKey) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      return {
        x: Math.round((startPose.x + dx) * 10) / 10,
        y: Math.round((startPose.y + dy) * 10) / 10,
      };
    }

    if (mode === 'rotate') {
      const curAngle = (Math.atan2(pt.y - wPy, pt.x - wPx) * 180) / Math.PI;
      const rawDelta = ((curAngle - startPointerAngleDeg + 540) % 360) - 180;
      let nextRot = startPose.rotation + rawDelta;
      if (shiftKey) {
        nextRot = Math.round(nextRot / 15) * 15;
      }
      return {
        rotation: Math.round(nextRot * 10) / 10,
      };
    }

    if (mode === 'pivot') {
      const localPt = inverseTransformPointByPose(pt, startPose, ADVANCED_TIMELINE_VIEWBOX_SIZE);
      const nextPivot: EntityPivot = {
        x: Math.max(
          -0.5,
          Math.min(1.5, Math.round((localPt.x / ADVANCED_TIMELINE_VIEWBOX_SIZE) * 1000) / 1000)
        ),
        y: Math.max(
          -0.5,
          Math.min(1.5, Math.round((localPt.y / ADVANCED_TIMELINE_VIEWBOX_SIZE) * 1000) / 1000)
        ),
      };
      return reanchorPoseForLayerPivotChange(
        startPose,
        nextPivot,
        ADVANCED_TIMELINE_VIEWBOX_SIZE
      );
    }

    // 8 poignées de mise à l'échelle : bord/coin opposé ancré par défaut, Alt = centre/pivot, Shift = proportionnel
    const handleDef = SCALE_HANDLE_DEFS.find((h) => h.id === mode);
    if (!handleDef) return {};
    const { hx, hy } = handleDef;

    const sRx = sBox.x - pad;
    const sRy = sBox.y - pad;
    const sRw = sBox.width + pad * 2;
    const sRh = sBox.height + pad * 2;

    const handleBase = {
      x: hx === 0 ? sBox.centerX : hx < 0 ? sRx : sRx + sRw,
      y: hy === 0 ? sBox.centerY : hy < 0 ? sRy : sRy + sRh,
    };

    const oppAnchorBase = {
      x: hx === 0 ? sBox.centerX : hx > 0 ? sRx : sRx + sRw,
      y: hy === 0 ? sBox.centerY : hy > 0 ? sRy : sRy + sRh,
    };

    let anchorBase = altKey ? { x: spx, y: spy } : oppAnchorBase;
    if (
      altKey &&
      ((hx !== 0 && Math.abs(handleBase.x - anchorBase.x) < 2) ||
        (hy !== 0 && Math.abs(handleBase.y - anchorBase.y) < 2))
    ) {
      anchorBase = oppAnchorBase;
    }

    const worldAnchor = transformPointByPose(
      anchorBase,
      startPose,
      ADVANCED_TIMELINE_VIEWBOX_SIZE
    );
    const radNeg = (-startPose.rotation * Math.PI) / 180;
    const cosNeg = Math.cos(radNeg);
    const sinNeg = Math.sin(radNeg);
    const vx = pt.x - worldAnchor.x;
    const vy = pt.y - worldAnchor.y;
    const curLocalX = vx * cosNeg - vy * sinNeg;
    const curLocalY = vx * sinNeg + vy * cosNeg;

    const startLocalX = (handleBase.x - anchorBase.x) * startPose.scaleX;
    const startLocalY = (handleBase.y - anchorBase.y) * startPose.scaleY;

    let ratioX =
      hx !== 0 && Math.abs(startLocalX) > 2 ? Math.max(0.05, curLocalX / startLocalX) : 1;
    let ratioY =
      hy !== 0 && Math.abs(startLocalY) > 2 ? Math.max(0.05, curLocalY / startLocalY) : 1;

    if (shiftKey) {
      if (hx !== 0 && hy !== 0) {
        const u = Math.abs(ratioX - 1) >= Math.abs(ratioY - 1) ? ratioX : ratioY;
        ratioX = u;
        ratioY = u;
      } else if (hx !== 0) {
        ratioY = ratioX;
      } else if (hy !== 0) {
        ratioX = ratioY;
      }
    }

    const applyX = hx !== 0 || shiftKey;
    const applyY = hy !== 0 || shiftKey;
    const nextScaleX = applyX
      ? Math.max(0.1, Math.min(5, startPose.scaleX * ratioX))
      : startPose.scaleX;
    const nextScaleY = applyY
      ? Math.max(0.1, Math.min(5, startPose.scaleY * ratioY))
      : startPose.scaleY;

    const offX = anchorBase.x - spx;
    const offY = anchorBase.y - spy;
    const dOffX = offX * (startPose.scaleX - nextScaleX);
    const dOffY = offY * (startPose.scaleY - nextScaleY);
    const radPos = (startPose.rotation * Math.PI) / 180;
    const nextX = startPose.x + dOffX * Math.cos(radPos) - dOffY * Math.sin(radPos);
    const nextY = startPose.y + dOffX * Math.sin(radPos) + dOffY * Math.cos(radPos);

    return {
      scaleX: Math.round(nextScaleX * 100) / 100,
      scaleY: Math.round(nextScaleY * 100) / 100,
      x: Math.round(nextX * 10) / 10,
      y: Math.round(nextY * 10) / 10,
    };
  };

  const handleStartDrag = (mode: GizmoDragMode, e: React.PointerEvent<SVGElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      // noop
    }
    const pt = getSVGCoordinates(e);
    const snap: DragSnapshot = {
      mode,
      startSvg: pt,
      startPose: { ...pose, pivot: { ...pose.pivot } },
      startPointerAngleDeg: (Math.atan2(pt.y - worldPivotY, pt.x - worldPivotX) * 180) / Math.PI,
      box: { ...box },
    };
    dragRef.current = snap;
    lastPatchRef.current = null;
    setActiveMode(mode);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGElement>) => {
    const snap = dragRef.current;
    if (!snap) return;
    e.stopPropagation();
    const pt = getSVGCoordinates(e);
    const patch = computePatchFromPointer(snap, pt, e.shiftKey, e.altKey);
    lastPatchRef.current = patch;
    onPoseChange(patch, false);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGElement>) => {
    const snap = dragRef.current;
    if (!snap) return;
    e.stopPropagation();
    try {
      (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
    } catch {
      // noop
    }
    dragRef.current = null;
    setActiveMode(null);
    const finalPatch = lastPatchRef.current;
    lastPatchRef.current = null;
    if (finalPatch) {
      onPoseChange(finalPatch, true);
    }
  };

  // Coordonnées monde non-déformées du cadre, des 8 poignées et de la tige de rotation
  const corners = [
    transformPointByPose({ x: rx, y: ry }, pose),
    transformPointByPose({ x: rx + rw, y: ry }, pose),
    transformPointByPose({ x: rx + rw, y: ry + rh }, pose),
    transformPointByPose({ x: rx, y: ry + rh }, pose),
  ];
  const polygonPoints = corners.map((c) => `${c.x},${c.y}`).join(' ');

  const topMid = transformPointByPose({ x: box.centerX, y: ry }, pose);
  const centerWorld = transformPointByPose({ x: box.centerX, y: box.centerY }, pose);
  let dirX = topMid.x - centerWorld.x;
  let dirY = topMid.y - centerWorld.y;
  const dirLen = Math.hypot(dirX, dirY);
  if (dirLen < 1e-3) {
    const rad = ((pose.rotation - 90) * Math.PI) / 180;
    dirX = Math.cos(rad);
    dirY = Math.sin(rad);
  } else {
    dirX /= dirLen;
    dirY /= dirLen;
  }
  const rotKnob = {
    x: topMid.x + dirX * 14,
    y: topMid.y + dirY * 14,
  };

  const renderedHandles = SCALE_HANDLE_DEFS.map((h) => {
    const basePt = {
      x: h.hx === 0 ? box.centerX : h.hx < 0 ? rx : rx + rw,
      y: h.hy === 0 ? box.centerY : h.hy < 0 ? ry : ry + rh,
    };
    const worldPt = transformPointByPose(basePt, pose);
    return {
      ...h,
      x: worldPt.x,
      y: worldPt.y,
      isEdge: h.hx === 0 || h.hy === 0,
    };
  });

  return (
    <g
      className="select-none"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Zone transformée interactive du calque actif (rendue sans scale SVG pour 0 distorsion) */}
      <polygon
        points={polygonPoints}
        fill="rgba(79, 70, 229, 0.015)"
        stroke="#4f46e5"
        strokeWidth="1.05"
        strokeDasharray="3.5 2.5"
        className={activeMode === 'move' ? 'cursor-grabbing' : 'cursor-move'}
        onPointerDown={(e) => handleStartDrag('move', e)}
      />

      {/* Tige + poignée de rotation */}
      <line
        x1={topMid.x}
        y1={topMid.y}
        x2={rotKnob.x}
        y2={rotKnob.y}
        stroke="#4f46e5"
        strokeWidth="1.1"
        className="pointer-events-none"
      />
      <circle
        cx={rotKnob.x}
        cy={rotKnob.y}
        r="4"
        fill={activeMode === 'rotate' ? '#4f46e5' : '#ffffff'}
        stroke="#4f46e5"
        strokeWidth="1.4"
        className="cursor-grab"
        onPointerDown={(e) => handleStartDrag('rotate', e)}
      />

      {/* 8 poignées de mise à l'échelle (4 coins + 4 bords) */}
      {renderedHandles.map((h) => {
        const w = h.isEdge ? 5.2 : 6.2;
        const height = h.isEdge ? 5.2 : 6.2;
        return (
          <rect
            key={h.id}
            x={h.x - w / 2}
            y={h.y - height / 2}
            width={w}
            height={height}
            rx={h.isEdge ? 2.6 : 1.2}
            transform={`rotate(${pose.rotation} ${h.x} ${h.y})`}
            fill={activeMode === h.id ? '#4f46e5' : '#ffffff'}
            stroke="#4f46e5"
            strokeWidth="1.35"
            className={h.cursor}
            onPointerDown={(e) => handleStartDrag(h.id, e)}
          />
        );
      })}

      {/* Pivot d'animation local du calque (affiché uniquement sur demande pour ne pas surcharger) */}
      {showAnimPivot && (
        <g
          className="cursor-crosshair"
          onPointerDown={(e) => handleStartDrag('pivot', e)}
        >
          <circle
            cx={worldPivotX}
            cy={worldPivotY}
            r="7.5"
            fill="rgba(245, 158, 11, 0.14)"
            stroke="#d97706"
            strokeWidth="1.1"
            strokeDasharray="2.5 1.5"
          />
          <line
            x1={worldPivotX - 10}
            y1={worldPivotY}
            x2={worldPivotX + 10}
            y2={worldPivotY}
            stroke="#d97706"
            strokeWidth="1.2"
          />
          <line
            x1={worldPivotX}
            y1={worldPivotY - 10}
            x2={worldPivotX}
            y2={worldPivotY + 10}
            stroke="#d97706"
            strokeWidth="1.2"
          />
          <circle
            cx={worldPivotX}
            cy={worldPivotY}
            r="2.6"
            fill={activeMode === 'pivot' ? '#d97706' : '#fef3c7'}
            stroke="#d97706"
            strokeWidth="1.4"
          />
        </g>
      )}
    </g>
  );
};
