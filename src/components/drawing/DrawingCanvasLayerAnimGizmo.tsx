import React, { useRef, useState } from 'react';
import { EntityPivot, LayerKeyframe } from '../../types';
import {
  ADVANCED_TIMELINE_VIEWBOX_SIZE,
  EvaluatedLayerPose,
  LayerBoundsBox,
  buildLayerSvgTransform,
} from '../../utils/physics/advancedTimelineSolver';

type GizmoDragMode = 'move' | 'rotate' | 'scale_nw' | 'scale_ne' | 'scale_se' | 'scale_sw' | 'pivot';

interface DragSnapshot {
  mode: GizmoDragMode;
  startSvg: { x: number; y: number };
  startPose: EvaluatedLayerPose;
  startPointerAngleDeg: number;
  startLocalVec: { x: number; y: number };
}

interface DrawingCanvasLayerAnimGizmoProps {
  layerId: string;
  bounds: LayerBoundsBox | null;
  pose: EvaluatedLayerPose;
  getSVGCoordinates: (e: React.PointerEvent<any> | PointerEvent) => { x: number; y: number };
  onPoseChange: (patch: Partial<LayerKeyframe>, commitHistory: boolean) => void;
}

export const DrawingCanvasLayerAnimGizmo: React.FC<DrawingCanvasLayerAnimGizmoProps> = ({
  bounds,
  pose,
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

  const px = (pose.pivot?.x ?? 0.5) * ADVANCED_TIMELINE_VIEWBOX_SIZE;
  const py = (pose.pivot?.y ?? 0.5) * ADVANCED_TIMELINE_VIEWBOX_SIZE;
  const worldPivotX = px + pose.x;
  const worldPivotY = py + pose.y;
  const svgTransform = buildLayerSvgTransform(pose, ADVANCED_TIMELINE_VIEWBOX_SIZE);

  const computePatchFromPointer = (
    snap: DragSnapshot,
    pt: { x: number; y: number },
    shiftKey: boolean
  ): Partial<LayerKeyframe> => {
    const { mode, startSvg, startPose, startPointerAngleDeg, startLocalVec } = snap;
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
      const nextPivot: EntityPivot = {
        x: Math.max(-0.5, Math.min(1.5, Math.round(((pt.x - startPose.x) / ADVANCED_TIMELINE_VIEWBOX_SIZE) * 1000) / 1000)),
        y: Math.max(-0.5, Math.min(1.5, Math.round(((pt.y - startPose.y) / ADVANCED_TIMELINE_VIEWBOX_SIZE) * 1000) / 1000)),
      };
      return { pivot: nextPivot };
    }

    // Scale corners
    const rad = (-startPose.rotation * Math.PI) / 180;
    const vx = pt.x - wPx;
    const vy = pt.y - wPy;
    const lx = vx * Math.cos(rad) - vy * Math.sin(rad);
    const ly = vx * Math.sin(rad) + vy * Math.cos(rad);

    const ratioX = Math.abs(startLocalVec.x) > 4 ? lx / startLocalVec.x : 1;
    const ratioY = Math.abs(startLocalVec.y) > 4 ? ly / startLocalVec.y : 1;

    let nextScaleX = Math.max(0.1, Math.min(5, startPose.scaleX * ratioX));
    let nextScaleY = Math.max(0.1, Math.min(5, startPose.scaleY * ratioY));

    if (shiftKey) {
      const avgRatio = (ratioX + ratioY) / 2;
      nextScaleX = Math.max(0.1, Math.min(5, startPose.scaleX * avgRatio));
      nextScaleY = Math.max(0.1, Math.min(5, startPose.scaleY * avgRatio));
    }

    return {
      scaleX: Math.round(nextScaleX * 100) / 100,
      scaleY: Math.round(nextScaleY * 100) / 100,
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
    const rad = (-pose.rotation * Math.PI) / 180;
    const vx = pt.x - worldPivotX;
    const vy = pt.y - worldPivotY;
    const snap: DragSnapshot = {
      mode,
      startSvg: pt,
      startPose: { ...pose, pivot: { ...pose.pivot } },
      startPointerAngleDeg: (Math.atan2(pt.y - worldPivotY, pt.x - worldPivotX) * 180) / Math.PI,
      startLocalVec: {
        x: vx * Math.cos(rad) - vy * Math.sin(rad),
        y: vx * Math.sin(rad) + vy * Math.cos(rad),
      },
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
    const patch = computePatchFromPointer(snap, pt, e.shiftKey);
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

  const pad = 3;
  const rx = box.x - pad;
  const ry = box.y - pad;
  const rw = box.width + pad * 2;
  const rh = box.height + pad * 2;
  const rotHandleY = ry - 14;

  return (
    <g
      className="select-none"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Zone transformée du calque actif */}
      <g transform={svgTransform}>
        {/* Cadre englobant visuel (click-through pour pouvoir toujours sélectionner un tracé) */}
        <rect
          x={rx}
          y={ry}
          width={rw}
          height={rh}
          fill="none"
          stroke="#4f46e5"
          strokeWidth="1.05"
          strokeDasharray="3.5 2.5"
          className="pointer-events-none"
        />

        {/* Poignée centrale de déplacement du calque */}
        <g
          className={activeMode === 'move' ? 'cursor-grabbing' : 'cursor-grab'}
          onPointerDown={(e) => handleStartDrag('move', e)}
        >
          <circle
            cx={box.centerX}
            cy={box.centerY}
            r="6.2"
            fill={activeMode === 'move' ? '#4f46e5' : 'rgba(255,255,255,0.92)'}
            stroke="#4f46e5"
            strokeWidth="1.35"
          />
          <path
            d={`M ${box.centerX - 3.2} ${box.centerY} L ${box.centerX + 3.2} ${box.centerY} M ${box.centerX} ${box.centerY - 3.2} L ${box.centerX} ${box.centerY + 3.2}`}
            stroke={activeMode === 'move' ? '#ffffff' : '#4f46e5'}
            strokeWidth="1.25"
            strokeLinecap="round"
            className="pointer-events-none"
          />
        </g>

        {/* Tige + poignée de rotation */}
        <line
          x1={box.centerX}
          y1={ry}
          x2={box.centerX}
          y2={rotHandleY}
          stroke="#4f46e5"
          strokeWidth="1.1"
          className="pointer-events-none"
        />
        <circle
          cx={box.centerX}
          cy={rotHandleY}
          r="4.2"
          fill={activeMode === 'rotate' ? '#4f46e5' : '#ffffff'}
          stroke="#4f46e5"
          strokeWidth="1.4"
          className="cursor-grab"
          onPointerDown={(e) => handleStartDrag('rotate', e)}
        />

        {/* 4 poignées de mise à l'échelle */}
        {(
          [
            { id: 'scale_nw', cx: rx, cy: ry, cursor: 'cursor-nwse-resize' },
            { id: 'scale_ne', cx: rx + rw, cy: ry, cursor: 'cursor-nesw-resize' },
            { id: 'scale_se', cx: rx + rw, cy: ry + rh, cursor: 'cursor-nwse-resize' },
            { id: 'scale_sw', cx: rx, cy: ry + rh, cursor: 'cursor-nesw-resize' },
          ] as const
        ).map((h) => (
          <rect
            key={h.id}
            x={h.cx - 3.2}
            y={h.cy - 3.2}
            width="6.4"
            height="6.4"
            rx="1.2"
            fill={activeMode === h.id ? '#4f46e5' : '#ffffff'}
            stroke="#4f46e5"
            strokeWidth="1.35"
            className={h.cursor}
            onPointerDown={(e) => handleStartDrag(h.id, e)}
          />
        ))}
      </g>

      {/* Poignée Pivot local du calque (rendue en espace SVG monde pour manipulation directe) */}
      <g
        className="cursor-crosshair"
        onPointerDown={(e) => handleStartDrag('pivot', e)}
      >
        <circle
          cx={worldPivotX}
          cy={worldPivotY}
          r="6.5"
          fill="rgba(79, 70, 229, 0.14)"
          stroke="#4f46e5"
          strokeWidth="1"
          strokeDasharray="2 1.5"
        />
        <line
          x1={worldPivotX - 8}
          y1={worldPivotY}
          x2={worldPivotX + 8}
          y2={worldPivotY}
          stroke="#4f46e5"
          strokeWidth="1.15"
        />
        <line
          x1={worldPivotX}
          y1={worldPivotY - 8}
          x2={worldPivotX}
          y2={worldPivotY + 8}
          stroke="#4f46e5"
          strokeWidth="1.15"
        />
        <circle
          cx={worldPivotX}
          cy={worldPivotY}
          r="2.4"
          fill={activeMode === 'pivot' ? '#4f46e5' : '#ffffff'}
          stroke="#4f46e5"
          strokeWidth="1.4"
        />
      </g>
    </g>
  );
};
