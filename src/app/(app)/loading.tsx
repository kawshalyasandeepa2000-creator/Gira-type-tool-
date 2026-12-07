export default function Loading() {
  return (
    <div className="page">
      <div className="card glass" style={{ height: 28, width: 180 }} />
      <div className="grid-4">{[1, 2, 3, 4].map((item) => <div key={item} className="card glass" style={{ height: 96 }} />)}</div>
      <div className="card glass" style={{ height: 280 }} />
    </div>
  );
}
