import React from 'react';
import { clamp } from '../utils';
export default function ProgressBar({ value, goal, color = 'var(--lime)' }) {
  const percent = goal ? clamp((value / goal) * 100) : 0;
  return <div className="progress-track"><div className="progress-fill" style={{ width: `${percent}%`, background: color }} /></div>;
}
