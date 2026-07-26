import React from 'react';

export default function WeightChart({ entries }) {
  if (entries.length < 2) return <div className="empty-chart">Добавьте минимум две записи — здесь появится график</div>;
  const width = 700, height = 240, padding = 30;
  const values = entries.map((item) => Number(item.weight));
  const min = Math.min(...values) - 1, max = Math.max(...values) + 1;
  const points = entries.map((item, index) => ({
    x: padding + index / (entries.length - 1) * (width - padding * 2),
    y: padding + (max - Number(item.weight)) / (max - min || 1) * (height - padding * 2), item,
  }));
  const line = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const area = `${line} L ${points.at(-1).x} ${height - padding} L ${points[0].x} ${height - padding} Z`;
  return <div className="chart-wrap"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="График веса"><defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b8f34a" stopOpacity=".35"/><stop offset="1" stopColor="#b8f34a" stopOpacity="0"/></linearGradient></defs><path d={area} fill="url(#chartFill)"/><path d={line} fill="none" stroke="#b8f34a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>{points.map(({ x,y,item }) => <g key={item.id}><circle cx={x} cy={y} r="6" fill="#0e1412" stroke="#b8f34a" strokeWidth="4"/><text x={x} y={y-14} textAnchor="middle">{item.weight}</text></g>)}</svg></div>;
}
