export function NscLogo() {
  return (
    <div className="flex items-center gap-1 text-xl tracking-tight text-[#103458]">
      <svg
        width="35"
        height="35"
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="20" cy="20" r="13.8" stroke="#103458" strokeWidth="3" />
        <ellipse
          cx="20"
          cy="20"
          rx="20"
          ry="7.5"
          transform="rotate(-38 20 20)"
          stroke="#009d97"
          strokeWidth="3"
        />
        <circle cx="34" cy="8" r="3.7" fill="#009d97" />
      </svg>
      <b>nsc</b>global
    </div>
  );
}
