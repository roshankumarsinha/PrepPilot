/** One number on the Dashboard, e.g. "Note chunks · 1,933 · from 367 files". */
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';

/** A card with a label, a big number, an optional hint and an icon. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-4">
        <div>
          <p className="text-muted-foreground text-sm">{label}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          {hint && <p className="text-muted-foreground mt-1 text-xs">{hint}</p>}
        </div>
        <Icon aria-hidden className="text-muted-foreground size-5" />
      </CardContent>
    </Card>
  );
}
