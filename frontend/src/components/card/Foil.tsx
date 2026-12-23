const SPARKS = [
  { right: '9%', top: '7%', width: '13%', animationDelay: '0s' },
  { left: '8%', top: '46%', width: '8%', animationDelay: '0.9s' },
  { right: '16%', bottom: '17%', width: '10%', animationDelay: '1.7s' },
]

/** O brilho de figurinha rara sobre a capa de um favorito. */
export function Foil() {
  return (
    <div data-testid="foil" aria-hidden="true" className="foil">
      {SPARKS.map((spark) => (
        <svg key={spark.animationDelay} viewBox="0 0 20 20" className="foil-spark" style={spark}>
          <path d="M10 0c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10z" />
        </svg>
      ))}
    </div>
  )
}
