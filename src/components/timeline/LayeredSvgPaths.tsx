import React from 'react';
import { DrawingLayer, VectorPath } from '../../types';
import {
  EvaluatedLayerPose,
  transformVectorPathByPose,
} from '../../utils/physics/advancedTimelineSolver';
import { sanitizeSvgPathForWebKit } from '../../utils/vectorDrawing';

interface LayeredSvgPathsProps {
  paths: VectorPath[];
  layers?: DrawingLayer[];
  poses?: Record<string, EvaluatedLayerPose> | null;
}

/**
 * Rend une pile de calques vectoriels dans un repère SVG 200x200 en appliquant
 * optionnellement les poses évaluées d'une Timeline Avancée (transform géométrique sans distorsion de trait, opacité, couleur, épaisseur).
 */
export const LayeredSvgPaths: React.FC<LayeredSvgPathsProps> = ({
  paths,
  layers,
  poses,
}) => {
  if (!paths || paths.length === 0) return null;

  const effectiveLayers: DrawingLayer[] =
    layers && layers.length > 0
      ? layers
      : [{ id: 'layer-1', name: 'Calque 1', visible: true, locked: false, opacity: 1 }];

  const fallbackLayerId = effectiveLayers[effectiveLayers.length - 1]?.id || 'layer-1';
  const layerIds = new Set(effectiveLayers.map((l) => l.id));

  return (
    <>
      {[...effectiveLayers].reverse().map((layer) => {
        if (!layer.visible) return null;
        const pose = poses?.[layer.id];
        const baseLayerPaths = paths.filter((p) => {
          const resolvedId = p.layerId && layerIds.has(p.layerId) ? p.layerId : fallbackLayerId;
          return resolvedId === layer.id;
        });
        const layerPaths =
          pose?.morphedPaths && pose.morphedPaths.length > 0 ? pose.morphedPaths : baseLayerPaths;
        if (layerPaths.length === 0) return null;

        const opacity = pose ? pose.opacity : layer.opacity ?? 1;

        return (
          <g key={layer.id} opacity={opacity}>
            {layerPaths.map((rawPath) => {
              const p = pose ? transformVectorPathByPose(rawPath, pose) : rawPath;
              const effectiveStroke =
                pose?.overrideStrokeColor && pose.strokeColor && p.stroke !== 'none'
                  ? pose.strokeColor
                  : p.stroke;
              const effectiveFill =
                pose?.overrideFillColor && pose.fillColor && p.fill && p.fill !== 'none'
                  ? pose.fillColor
                  : p.fill || 'none';
              const effectiveStrokeWidth =
                pose && p.strokeWidth > 0
                  ? Math.max(0.25, Math.round(p.strokeWidth * pose.strokeWidthScale * 100) / 100)
                  : p.strokeWidth;

              return (
                <path
                  key={p.id}
                  d={sanitizeSvgPathForWebKit(p.d)}
                  stroke={effectiveStroke}
                  strokeWidth={effectiveStrokeWidth}
                  fill={effectiveFill}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  shapeRendering="geometricPrecision"
                />
              );
            })}
          </g>
        );
      })}
    </>
  );
};
