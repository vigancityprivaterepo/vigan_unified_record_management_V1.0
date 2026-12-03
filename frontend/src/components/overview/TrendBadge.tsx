import { Icon } from '@/components/Icon';

// Boxed arrow + change. The arrow and the words carry the direction, so the
// badge reads the same in grayscale or to a screen reader.
export function TrendBadge({ now, prev, kind, against }: {
  now: number;
  prev: number;
  kind: 'percent' | 'points' | 'count';
  against: string; // "September"
}) {
  const diff = kind === 'percent' ? (prev ? ((now - prev) / prev) * 100 : 0) : now - prev;
  const shown = kind === 'count' ? Math.abs(diff).toLocaleString() : Math.abs(diff).toFixed(1);
  const unit = kind === 'percent' ? '%' : kind === 'points' ? ' pts' : '';
  if (kind === 'percent' && !prev) return null;
  if (Math.abs(diff) < (kind === 'count' ? 1 : 0.05)) {
    return <span className="ov-badge ov-badge--flat" title={`Same as ${against}`}>No change</span>;
  }
  const up = diff > 0;
  return (
    <span className="ov-badge" role="img" aria-label={`${up ? 'Up' : 'Down'} ${shown}${unit} from ${against}`} title={`Compared with ${against}`}>
      <Icon name={up ? 'trendUp' : 'trendDown'} size={16} />
      {up ? '+' : '−'}{shown}{unit}
    </span>
  );
}
