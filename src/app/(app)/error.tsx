"use client";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card glass page">
      <h1>Something went wrong</h1>
      <p className="muted">{error.message || "The last action could not be completed."}</p>
      <button className="btn-primary" type="button" onClick={reset}>Try again</button>
    </div>
  );
}
