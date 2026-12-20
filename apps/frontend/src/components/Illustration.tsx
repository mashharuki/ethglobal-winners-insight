export function Illustration() {
  return (
    <svg className="chart" viewBox="0 0 232 99" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="bar" x2="0" y2="1">
          <stop stopColor="#7870fc" />
          <stop offset="1" stopColor="#473bd4" />
        </linearGradient>
      </defs>
      <g stroke="#dddafe" strokeWidth=".8">
        {[0, 1, 2, 3, 4].map((i) => (
          <path
            key={i}
            d={`M${31 + i * 20} ${55 - i * 6}l81 38M${204 - i * 20} ${55 - i * 6}l-81 38`}
          />
        ))}
      </g>
      {[
        [68, 71, 16],
        [94, 81, 35],
        [120, 71, 45],
        [146, 60, 50],
      ].map(([x, y, h], i) => (
        <g key={x} transform={`translate(${x} ${y - h})`}>
          <path d={`M0 5l11 5v${h}l-11-5z`} fill={i === 3 ? "#463ad1" : "url(#bar)"} />
          <path d={`M11 10l11-5v${h}l-11 5z`} fill="#302796" />
          <path d="M0 5 11 0l11 5-11 5z" fill="#afaaff" />
        </g>
      ))}
      <path
        d="m61 42 22-17 15 4 30-21m-9 1 9-1-2 9"
        stroke="#5d53ee"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m177 28 2 6 6 2-6 2-2 6-2-6-6-2 6-2zm-125 23 1 4 4 1-4 1-1 4-1-4-4-1 4-1z"
        fill="#8475f9"
      />
    </svg>
  );
}
