/** A rating change: the triangle carries the colour, the number stays in the text colour. */
export function Change({ value }: { value: number | null }) {
  if (value === null) return <span className="muted">–</span>;
  const direction = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
  return (
    <span className={`change ${direction}`}>
      {value !== 0 && <span className="visually-hidden">{direction} </span>}
      {Math.abs(value)}
    </span>
  );
}
