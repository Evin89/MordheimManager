import { strings } from '../strings';

/**
 * The app's credit line on a printed sheet: emblem, wordmark and domain.
 *
 * Shared by the event sheet (§43.12) and the warband roster sheet (§4.1.1) so
 * every printout credits the app the same way, small and at the foot.
 *
 * The emblem is `public/brand/mm-emblem-ink.svg`, the one-colour line version
 * drawn for print. The painted app icon prints as a dark grey blob that eats
 * toner, even with a greyscale filter, so it never goes on a sheet. The SVG
 * fills with `currentColor`, which an `<img>` resolves to black.
 */
export default function PrintBrand({ align = 'end' }: { align?: 'start' | 'end' }) {
  return (
    <span className={`flex items-center gap-1.5 ${align === 'end' ? 'justify-end' : 'justify-start'}`}>
      <img src="/brand/mm-emblem-ink.svg" alt="" className="w-5 h-5 shrink-0" />
      <span className="font-display text-[14px] leading-none">{strings.eventSheet.brand}</span>
      <span className="font-ui text-[10.5px] tracking-[0.04em] text-ink-faded">{strings.eventSheet.brandUrl}</span>
    </span>
  );
}
