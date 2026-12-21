const VARIANT_CLASSES = {
  primary:
    'bg-[#769BCB] text-[#101216] hover:bg-[#89add9] active:bg-[#6589b8] shadow-sm shadow-[#769BCB]/15',
  secondary:
    'bg-[#292F38] text-[#E8EDF3] border border-[#363e4a] hover:bg-[#323944] hover:border-[#465060]',
  ghost:
    'bg-transparent text-[#B9C1CC] border border-[#292F38] hover:text-[#E8EDF3] hover:border-[#3d4654] hover:bg-[#191D23]',
};

const SIZE_CLASSES = {
  sm: 'px-3.5 py-2 text-xs rounded-lg',
  md: 'px-5 py-2.5 text-sm rounded-xl',
  lg: 'px-6 py-3.5 text-sm rounded-xl',
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-medium tracking-tight transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#769BCB] focus-visible:ring-offset-2 focus-visible:ring-offset-[#101216] disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary} ${SIZE_CLASSES[size] || SIZE_CLASSES.md} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
