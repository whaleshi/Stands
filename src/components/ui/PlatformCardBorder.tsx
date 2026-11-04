export function PlatformCardBorder() {
  return <svg className="platform-card-border" aria-hidden="true" focusable="false">
    <rect className="platform-card-border-track" pathLength={100}/>
    <rect className="platform-card-border-runner" pathLength={100}/>
  </svg>;
}
