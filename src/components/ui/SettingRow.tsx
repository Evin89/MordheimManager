import { useId, type ReactNode } from 'react';
import { strings } from '../../strings';

export default function SettingRow({
  label, description, control, details, status, children, stacked = false,
}: {
  label: string;
  description: string;
  control?: (props: { 'aria-labelledby': string; 'aria-describedby': string }) => ReactNode;
  details?: string;
  status?: string;
  children?: ReactNode;
  stacked?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-h-[48px] space-y-2 border-t border-ink-800 py-3">
      <div className={stacked ? 'space-y-2' : 'flex items-start justify-between gap-3'}>
        <div className="min-w-0">
          <p id={id} className="text-sm font-semibold text-bone-100">{label}</p>
          <p id={id + '-description'} className="text-sm text-bone-300">{description}</p>
          {status && <p role="status" className="mt-1 text-xs text-bone-400">{status}</p>}
        </div>
        {control && <div className={stacked ? '' : 'shrink-0'}>
          {control({ 'aria-labelledby': id, 'aria-describedby': id + '-description' })}
        </div>}
      </div>
      {details && (
        <details>
          <summary className="w-fit cursor-pointer py-3.5 min-h-[48px] text-sm font-semibold text-ember-400">
            {strings.campaign.settings.explain}
          </summary>
          <p className="text-sm text-bone-300">{details}</p>
        </details>
      )}
      {children}
    </div>
  );
}
