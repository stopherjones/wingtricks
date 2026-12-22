import { WORLD_LAND_PATH, WORLD_VIEWBOX } from '../game/worldLand';

interface WorldMapProps {
  lat: number;
  lng: number;
  label?: string | null;
}

// Equirectangular projection: x = lng + 180, y = 90 - lat (1 unit = 1 degree).
export function WorldMap({ lat, lng, label }: WorldMapProps) {
  const { width, height } = WORLD_VIEWBOX;
  const x = lng + 180;
  const y = 90 - lat;

  const meridians = Array.from({ length: 11 }, (_, i) => i * 30);
  const parallels = Array.from({ length: 5 }, (_, i) => i * 30);

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`World map showing sighting at ${lat.toFixed(1)}, ${lng.toFixed(1)}`}
        className="w-full h-auto rounded-md border border-[#B8A58D]/70 bg-[#E9DFCB]"
      >
        <g stroke="#C9B99C" strokeWidth="0.3" fill="none">
          {meridians.map((m) => (
            <line key={`m${m}`} x1={m} y1={0} x2={m} y2={height} />
          ))}
          {parallels.map((p) => (
            <line key={`p${p}`} x1={0} y1={p} x2={width} y2={p} />
          ))}
        </g>
        <path
          d={WORLD_LAND_PATH}
          fill="#D6C4A2"
          stroke="#8E765B"
          strokeWidth="0.25"
          strokeLinejoin="round"
        />
        <circle cx={x} cy={y} r={6} fill="none" stroke="#B85021" strokeWidth="0.8" />
        <circle cx={x} cy={y} r={2.5} fill="#B85021" />
      </svg>
      <figcaption className="mt-1 text-[11px] text-ink-muted leading-snug">
        {label ? `${label} · ` : ''}
        {Math.abs(lat).toFixed(1)}°{lat >= 0 ? 'N' : 'S'},{' '}
        {Math.abs(lng).toFixed(1)}°{lng >= 0 ? 'E' : 'W'}
        <span className="block text-[10px] opacity-80">
          Approximate; observers can blur locations.
        </span>
      </figcaption>
    </figure>
  );
}
