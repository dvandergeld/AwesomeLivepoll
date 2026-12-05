function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

export default function PresenterCard({ presenter, compact = false }) {
  return (
    <div className={`presenter-card ${compact ? 'compact' : ''}`}>
      {presenter.avatar
        ? <img className="presenter-photo" src={presenter.avatar} alt="" />
        : <span className="presenter-photo initials">{initials(presenter.name)}</span>}
      <span className="presenter-text">
        <strong>{presenter.name}</strong>
        {presenter.jobTitle && <span>{presenter.jobTitle}</span>}
      </span>
    </div>
  );
}

