'use client';
import React from 'react';
import { ScoreNode } from '@/components/nodes/score-node';
import { ScoreProperties } from '@/components/properties/score-properties';
import type { ScoreData } from '@/types/score';
import { scoreExecutor } from '@/lib/execution/executors/score-executor';
import { defaultScoreData } from '@/lib/score/defaults';
import { registerNodeType } from '../registry';

const ScorePropertiesAdapter = ({
  data,
  onChange,
}: {
  data: Record<string, unknown>;
  onChange: (patch: Record<string, unknown>) => void;
}) => (
  <ScoreProperties
    data={data as unknown as ScoreData}
    onChange={onChange as (patch: Partial<ScoreData>) => void}
  />
);

registerNodeType({
  type: 'score',
  palette: {
    label: 'Score',
    // The viewport gives a dropped node the user's default model for its judge
    defaultData: defaultScoreData('') as unknown as Record<string, unknown>,
  },
  executor: scoreExecutor,
  canvasComponent: ScoreNode,
  propertiesComponent: ScorePropertiesAdapter,
});
