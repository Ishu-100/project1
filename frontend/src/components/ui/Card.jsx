export default function Card({ children, hover = false, className = '' }) {
  return (
    <div
      className={`rounded-2xl border border-[#292F38] bg-[#191D23] transition-all duration-300 ${
        hover ? 'hover:border-[#3a4350] hover:bg-[#1d2229] hover:shadow-xl hover:shadow-black/30' : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}
