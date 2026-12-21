const TONE_CLASSES = {
  accent: 'border-[#769BCB]/30 bg-[#769BCB]/10 text-[#9cb9df]',
  available: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300',
  soldout: 'border-rose-500/25 bg-rose-500/10 text-rose-300',
  neutral: 'border-[#292F38] bg-[#292F38]/70 text-[#B9C1CC]',
};

export default function Badge({ children, tone = 'neutral', className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide ${TONE_CLASSES[tone] || TONE_CLASSES.neutral} ${className}`}
    >
      {children}
    </span>
  );
}
