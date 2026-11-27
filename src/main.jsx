import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { APIProvider, Map, AdvancedMarker, InfoWindow } from '@vis.gl/react-google-maps';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip, Legend, ArcElement, PointElement, LineElement, Filler } from 'chart.js';
import { BinMapScreen, CollectionScreen, ReportsScreen, LeaderboardScreen, InsightsScreen, SettingsScreen } from './screens.jsx';
import './styles.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend, ArcElement, PointElement, LineElement, Filler);

/* ── API helpers ── */
// In production, an empty VITE_API_URL means same-origin API requests.
// During local development, requests use the separate Express server.
const API = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:4000' : '');
const getToken = () => localStorage.getItem('campusloop-token');
async function api(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      ...options.headers,
    },
  });
  if (response.status === 401 && path !== '/api/auth/login') {
    localStorage.removeItem('campusloop-token');
    localStorage.removeItem('campusloop-user');
    window.dispatchEvent(new Event('auth-expired'));
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

/* ── SVG Icon Components ── */
const Icons = {
  leaf: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 20A7 7 0 0 1 9.8 6.9C15.5 4.9 17 3.5 19 2c1 2 2 4.5 2 8 0 5.5-4.5 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </svg>
  ),
  dashboard: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" />
    </svg>
  ),
  map: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m3 7 6-3 6 3 6-3v13l-6 3-6-3-6 3Z" /><path d="m9 4v13" /><path d="m15 7v13" />
    </svg>
  ),
  report: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="m10 12 2 2 4-4" />
    </svg>
  ),
  chart: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3v16a2 2 0 0 0 2 2h16" /><path d="m7 16 4-8 4 4 4-8" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
    </svg>
  ),
  plus: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  logout: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16,17 21,12 16,7" /><line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  ),
  close: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  ),
  recycle: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.5" />
      <path d="M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.784 1.784 0 0 0 0-1.775l-1.226-2.12" />
      <path d="m14 16-3 3 3 3" /><path d="M8.293 13.596 7.196 9.5 3.1 10.598" />
      <path d="m9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 12.065 3a1.784 1.784 0 0 1 1.578.887l4.052 7.034" />
      <path d="m14.5 9 3.5 1-1 3.5" />
    </svg>
  ),
  trash: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  ),
  alert: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <path d="M12 9v4" /><path d="M12 17h.01" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  ),
  clock: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" /><polyline points="12,6 12,12 16,14" />
    </svg>
  ),
  arrowRight: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14" /><path d="m12 5 7 7-7 7" />
    </svg>
  ),
  trophy: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" /><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" /><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  ),
  chevronDown: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  building: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="2" width="16" height="20" rx="2" /><path d="M9 22v-4h6v4" />
      <path d="M8 6h.01" /><path d="M16 6h.01" /><path d="M12 6h.01" />
      <path d="M12 10h.01" /><path d="M12 14h.01" /><path d="M16 10h.01" />
      <path d="M16 14h.01" /><path d="M8 10h.01" /><path d="M8 14h.01" />
    </svg>
  ),
  menu: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="18" x2="20" y2="18" />
    </svg>
  ),
  refresh: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </svg>
  ),
};

/* ── Animated counter ── */
function AnimatedNumber({ value, suffix = '' }) {
  const [display, setDisplay] = useState(0);
  const num = typeof value === 'string' ? parseFloat(value) || 0 : value || 0;
  useEffect(() => {
    const start = display;
    const diff = num - start;
    if (diff === 0) return;
    const duration = 600;
    const startTime = performance.now();
    function tick(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + diff * eased));
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }, [num]);
  return <>{display}{suffix}</>;
}

/* ── Greeting helper ── */
function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/* ── Login page ── */
function Login({ onLogin }) {
  const [email, setEmail] = useState('admin@campusloop.demo');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { requestAnimationFrame(() => setMounted(true)); }, []);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      localStorage.setItem('campusloop-token', result.token);
      localStorage.setItem('campusloop-user', JSON.stringify(result.user));
      onLogin(result.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`login-page ${mounted ? 'mounted' : ''}`}>
      {/* Background decorations */}
      <div className="login-bg">
        <div className="login-orb orb-1" />
        <div className="login-orb orb-2" />
        <div className="login-orb orb-3" />
      </div>

      <div className="login-card">
        <div className="login-logo">
          <div className="logo-icon">{Icons.leaf}</div>
          <span className="logo-text">campus<span>loop</span></span>
        </div>

        <div className="login-badge">
          <span className="pulse-dot" />
          SUSTAINABLE CAMPUS MANAGEMENT
        </div>

        <h1 className="login-heading">
          Welcome back<span className="accent-dot">.</span>
        </h1>
        <p className="login-sub">Sign in to manage bins, track reports, and monitor campus sustainability metrics.</p>

        <form onSubmit={submit} className="login-form">
          <div className="input-group">
            <label htmlFor="login-email">Email address</label>
            <input id="login-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@campus.edu" required autoFocus />
          </div>
          <div className="input-group">
            <label htmlFor="login-pass">Password</label>
            <input id="login-pass" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required />
          </div>
          {error && <div className="form-error"><span>!</span> {error}</div>}
          <button className="btn btn-primary btn-full" disabled={busy}>
            {busy ? <span className="spinner" /> : null}
            {busy ? 'Signing in…' : 'Sign in'}
            {!busy && <i className="btn-icon">{Icons.arrowRight}</i>}
          </button>
        </form>

        <div className="demo-section">
          <span className="demo-label">Quick demo access</span>
          <div className="demo-buttons">
            {[
              ['Admin', 'admin@campusloop.demo', 'admin123'],
              ['Housekeeping', 'housekeeping@campusloop.demo', 'clean123'],
              ['Student', 'student@campusloop.demo', 'student123'],
            ].map(([label, em, pw]) => (
              <button key={label} className="demo-btn" onClick={() => { setEmail(em); setPassword(pw); }}>
                <span className="demo-avatar">{label[0]}</span>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Google Map ── */
const CAMPUS_CENTER = { lat: 31.2546, lng: 75.7038 };
function prettyDate(value) { return value ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Not recorded'; }
function GoogleCampusMap({ bins, onReport, full = false, selectedId, onSelect, onLocationSelect }) {
  const [selected, setSelected] = useState(null);
  const [pickedLocation, setPickedLocation] = useState(null);
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const mapId = import.meta.env.VITE_GOOGLE_MAP_ID || 'DEMO_MAP_ID';
  useEffect(() => { if (selectedId) setSelected(bins.find(b => b.id === selectedId) || null); }, [selectedId, bins]);

  if (!apiKey)
    return (
      <div className="map-placeholder">
        <div className="map-placeholder-icon">{Icons.map}</div>
        <h3>Connect your Google Map</h3>
        <p>Add a Google Maps API key to <code>.env</code>, then restart the app.</p>
        <a href="https://console.cloud.google.com/google/maps-apis/credentials" target="_blank" rel="noreferrer">
          Get API key <i className="inline-icon">{Icons.arrowRight}</i>
        </a>
      </div>
    );

  return (
    <div className={`gmap-container ${full ? 'gmap-full-container' : ''}`}>
      <APIProvider apiKey={apiKey}>
        <Map className={`gmap ${full ? 'gmap-full' : ''}`} defaultCenter={CAMPUS_CENTER} defaultZoom={full ? 17 : 16} mapId={mapId} gestureHandling="greedy" mapTypeControl={false} streetViewControl={false} fullscreenControl zoomControl onClick={event=>{const point=event.detail?.latLng?.toJSON?.();if(point){setPickedLocation(point);onLocationSelect?.(point)}}}>
          <>
            {bins.map(bin => (
              <AdvancedMarker key={bin.id} position={{ lat: Number(bin.latitude), lng: Number(bin.longitude) }} title={bin.name} onClick={() => { setSelected(bin); onSelect?.(bin.id); }}>
                <div className={`gmap-pin ${bin.fillLevel >= 90 ? 'full' : bin.fillLevel >= 70 ? 'warn' : 'good'}`}>
                  {bin.wasteType === 'Recycling' ? Icons.recycle : bin.wasteType === 'Compost' ? Icons.leaf : Icons.trash}
                </div>
              </AdvancedMarker>
            ))}
            {pickedLocation&&<AdvancedMarker position={pickedLocation} title="Selected report location"><div className="report-location-pin">+</div></AdvancedMarker>}
            {selected && (
              <InfoWindow position={{ lat: Number(selected.latitude), lng: Number(selected.longitude) }} onCloseClick={() => setSelected(null)}>
                <div className="gmap-info">
                  <div className="gmap-info-head"><strong>{selected.name}</strong><small>{selected.id}</small></div>
                  <span>{selected.wasteType === 'Compost' ? 'Wet waste' : selected.wasteType === 'General' ? 'Dry waste' : 'Recyclable'} · {selected.block}</span>
                  <div className="gmap-fill-label"><b>{selected.fillLevel}% full</b><span className={`bin-status ${selected.fillLevel >= 90 ? 'critical' : selected.fillLevel >= 70 ? 'warning' : 'normal'}`}>{selected.fillLevel >= 90 ? 'Critical' : selected.fillLevel >= 70 ? 'Almost full' : 'Normal'}</span></div>
                  <div className="gmap-fill-track"><i className={selected.fillLevel >= 90 ? 'critical' : selected.fillLevel >= 70 ? 'warning' : ''} style={{ width: `${selected.fillLevel}%` }} /></div>
                  <small>Last collection · {prettyDate(selected.lastCollectedAt)}</small>
                  <small>Last updated · {prettyDate(selected.updatedAt)}{selected.isDemo ? ' · demo value' : ''}</small>
                  <button className="gmap-report" onClick={() => { setSelected(null); onReport?.(selected); }}>Report an issue</button>
                </div>
              </InfoWindow>
            )}
          </>
        </Map>
      </APIProvider>
      <div className="map-legend-bar">
        <div className="map-key-group">
          <strong>Bin type</strong>
          <span><i className="map-key-icon">{Icons.recycle}</i> Recyclable</span>
          <span><i className="map-key-icon">{Icons.leaf}</i> Wet / compost</span>
          <span><i className="map-key-icon">{Icons.trash}</i> Dry / general</span>
        </div>
        <div className="map-key-group">
          <strong>Fill level</strong>
          <span><i className="dot dot-good" /> Normal · under 70%</span>
          <span><i className="dot dot-warn" /> Almost full · 70–89%</span>
          <span><i className="dot dot-full" /> Critical · 90–100%</span>
        </div>
        <small className="map-key-note">Nearby place labels are from Google Maps. Overlapping markers may be separate nearby bins; zoom in to distinguish them.</small>
      </div>
    </div>
  );
}

/* ── Stat Card ── */
function StatCard({ icon, title, value, note, color, delay = 0 }) {
  const [vis, setVis] = useState(false);
  useEffect(() => { const t = setTimeout(() => setVis(true), delay); return () => clearTimeout(t); }, [delay]);
  return (
    <div className={`stat-card ${vis ? 'visible' : ''}`}>
      <div className={`stat-icon-wrap color-${color}`}>{icon}</div>
      <div className="stat-body">
        <span className="stat-label">{title}</span>
        <span className="stat-value">{typeof value === 'number' ? <AnimatedNumber value={value} /> : value}</span>
        <span className="stat-note">{note}</span>
      </div>
    </div>
  );
}

/* ── Report item ── */
function ReportItem({ r, user, onStatus, showStatus }) {
  const iconMap = { Overflowing: Icons.alert, Misuse: Icons.recycle, Damaged: Icons.trash };
  const colorMap = { Overflowing: 'red', Misuse: 'amber', Damaged: 'blue' };
  return (
    <div className="report-row">
      <div className={`report-icon color-${colorMap[r.type] || 'red'}`}>{iconMap[r.type] || Icons.alert}</div>
      <div className="report-body">
        <div className="report-title">{r.type} <span className="dot-sep">·</span> {r.block}</div>
        <div className="report-meta">
          {r.binName}
          {showStatus && <span className={`status-badge status-${r.status.toLowerCase()}`}>{r.status}</span>}
          <span className="dot-sep">·</span> {r.reporter || 'Campus user'}
        </div>
        {r.note && <div className="report-note">{r.note}</div>}
        {user.role !== 'student' && r.status !== 'Completed' && (
          <button className="action-link" onClick={() => onStatus(r, r.status === 'Open' ? 'Scheduled' : 'Completed')}>
            {r.status === 'Open' ? <>{Icons.clock} Schedule collection</> : <>{Icons.check} Mark completed</>}
          </button>
        )}
      </div>
      <span className="report-date">{new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(r.createdAt))}</span>
    </div>
  );
}

function ReportList({ reports, user, onStatus, showStatus = false }) {
  if (!reports.length) return (
    <div className="empty-state">
      <div className="empty-icon">{Icons.check}</div>
      <strong>All caught up!</strong>
      <p>No reports to show right now.</p>
    </div>
  );
  return (
    <div className="report-list">
      {reports.map(r => <ReportItem key={r.id} r={r} user={user} onStatus={onStatus} showStatus={showStatus} />)}
    </div>
  );
}

/* ── Main App ── */
function App() {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('campusloop-user')); }
    catch { return null; }
  });
  const [page, setPage] = useState('overview');
  const [bins, setBins] = useState([]);
  const [reports, setReports] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [summary, setSummary] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [leaderboard, setLeaderboard] = useState(null);
  const [adminUsers, setAdminUsers] = useState([]);
  const [query, setQuery] = useState('');
  const [selectedMapBinId, setSelectedMapBinId] = useState(null);
  const [filter, setFilter] = useState('all');
  const [modal, setModal] = useState(false);
  const [reportBinId, setReportBinId] = useState('');
  const [reportBlockId, setReportBlockId] = useState('');
  const [reportLocation, setReportLocation] = useState({ latitude: '', longitude: '' });
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [workflow, setWorkflow] = useState(null);
  const [toast, setToast] = useState('');
  const [range, setRange] = useState('week');
  const [leaderPeriod, setLeaderPeriod] = useState('month');
  const [analyticsDays, setAnalyticsDays] = useState(30);
  const [statusFilter, setStatusFilter] = useState('all');
  const [blockFilter, setBlockFilter] = useState('all');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const notify = useCallback(message => { setToast(message); setTimeout(() => setToast(''), 3000); }, []);
  const refresh = useCallback(async () => {
    if (!getToken()) return;
    try {
      const [b, r, s, campusBlocks] = await Promise.all([api('/api/bins'), api('/api/reports'), api('/api/summary'), api('/api/blocks')]);
      setBins(b); setReports(r); setSummary(s); setBlocks(campusBlocks); setLoadError('');
    } catch (e) { setLoadError(e.message); }
  }, []);

  useEffect(() => {
    refresh();
    const expired = () => setUser(null);
    window.addEventListener('auth-expired', expired);
    return () => window.removeEventListener('auth-expired', expired);
  }, [refresh]);

  useEffect(() => {
    if (!getToken()) return;
    if (user?.role === 'student' && ['collections', 'insights', 'settings'].includes(page)) {
      setPage('overview');
      return;
    }
    if (page === 'leaderboard') api(`/api/leaderboard?period=${leaderPeriod}`).then(setLeaderboard).catch(e => setLoadError(e.message));
    if (page === 'insights') api(`/api/analytics?days=${analyticsDays}`).then(setAnalytics).catch(e => setLoadError(e.message));
    if (page === 'settings' && user?.role === 'admin') api('/api/admin/users').then(setAdminUsers).catch(e => setLoadError(e.message));
  }, [page, leaderPeriod, analyticsDays, user]);

  const openReports = reports.filter(r => r.status !== 'Completed');
  const openCount = reports.filter(r => r.status === 'Open').length;
  const visibleBins = useMemo(() => bins.filter(b =>
    (filter === 'all' || b.wasteType === filter) &&
    (blockFilter === 'all' || String(b.blockId) === blockFilter) &&
    (statusFilter === 'all' || (statusFilter === 'normal' ? b.fillLevel < 70 : statusFilter === 'almost' ? b.fillLevel >= 70 && b.fillLevel < 90 : b.fillLevel >= 90)) &&
    `${b.id} ${b.name} ${b.block} ${b.wasteType}`.toLowerCase().includes(query.toLowerCase())
  ), [bins, filter, blockFilter, statusFilter, query]);

  async function submitReport(e) {
    e.preventDefault();
    const element = e.currentTarget;
    const form = new FormData(element);
    if (!form.get('binId')) {
      if (!reportLocation.latitude || !reportLocation.longitude) return notify('Choose an existing bin or capture the report location first.');
      form.set('latitude', reportLocation.latitude); form.set('longitude', reportLocation.longitude);
    }
    try {
      const submitted = await api('/api/reports', { method: 'POST', body: form });
      setModal(false);
      element.reset();
      setReportBinId(''); setReportBlockId(''); setReportLocation({ latitude: '', longitude: '' }); setLocationPickerOpen(false);
      await refresh();
      notify(`Report ${submitted.reference} sent to the facilities team`);
    } catch (err) { notify(err.message); }
  }

  async function setStatus(report, status) {
    setWorkflow({ report, status });
  }

  async function submitWorkflow(e) {
    e.preventDefault(); const form = new FormData(e.currentTarget); const body = { status: workflow.status };
    if (workflow.status === 'Scheduled') body.scheduledAt = new Date(form.get('scheduledAt')).toISOString();
    else { body.collectedKg = form.get('collectedKg'); body.completionNote = form.get('completionNote'); body.wasteType = form.get('wasteType'); }
    try {
      await api(`/api/reports/${workflow.report.id}/status`, { method: 'PATCH', body: JSON.stringify(body) });
      setWorkflow(null); await refresh(); notify(workflow.status === 'Scheduled' ? 'Collection scheduled' : 'Collection completed and recorded');
    } catch (err) { notify(err.message); }
  }

  function startReport(bin = null) { setReportBinId(bin?.id || ''); setReportBlockId(bin?.blockId ? String(bin.blockId) : ''); setReportLocation(bin ? { latitude: String(bin.latitude), longitude: String(bin.longitude) } : { latitude: '', longitude: '' }); setLocationPickerOpen(false); setModal(true); }
  function useMyLocation() { if (!navigator.geolocation) return notify('Location is unavailable in this browser.'); navigator.geolocation.getCurrentPosition(p => setReportLocation({ latitude: p.coords.latitude.toFixed(6), longitude: p.coords.longitude.toFixed(6) }), () => notify('Location permission was not granted.')); }

  async function changeRole(id, role) { try { await api(`/api/admin/users/${id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }); setAdminUsers(await api('/api/admin/users')); notify('User permissions updated'); } catch (e) { notify(e.message); } }
  async function updateBin(id, fillLevel) { try { await api(`/api/bins/${id}`, { method: 'PATCH', body: JSON.stringify({ fillLevel }) }); await refresh(); notify('Recorded fill level updated'); } catch (e) { notify(e.message); } }
  async function addBin(data) { try { await api('/api/bins', { method: 'POST', body: JSON.stringify(data) }); await refresh(); notify('Bin added to the campus map'); } catch (e) { notify(e.message); } }

  function logout() {
    localStorage.removeItem('campusloop-token');
    localStorage.removeItem('campusloop-user');
    setPage('overview');
    setUser(null);
  }

  if (!user) return <Login onLogin={nextUser => { setPage('overview'); setUser(nextUser); }} />;

  const navItems = [
    { id: 'overview', icon: Icons.dashboard, label: 'Overview' },
    { id: 'bins', icon: Icons.map, label: 'Bin Map' },
    { id: 'new-report', icon: Icons.plus, label: 'Report an Issue' },
    ...(user.role !== 'student' ? [{ id: 'collections', icon: Icons.recycle, label: 'Collections' }] : []),
    { id: 'reports', icon: Icons.report, label: user.role === 'student' ? 'My Reports' : 'Reports', badge: openCount },
    { id: 'leaderboard', icon: Icons.trophy, label: 'Leaderboard' },
    ...(user.role !== 'student' ? [{ id: 'insights', icon: Icons.chart, label: 'Insights' }] : []),
    ...(user.role === 'admin' ? [{ id: 'settings', icon: Icons.building, label: 'Settings' }] : []),
  ];

  const titles = { overview: 'Overview', bins: 'Bin Map', collections: 'Collection Management', reports: user.role === 'student' ? 'My Reports' : 'Reports', leaderboard: 'Leaderboard', insights: 'Insights & Analytics', settings: 'Settings' };

  /* ── Chart data ── */
  const barData = summary ? {
    labels: range === 'week' ? summary.weekly.map(d => d.day) : summary.monthly.map(d => d.week),
    datasets: [
      { label: 'Recycling', data: (range === 'week' ? summary.weekly : summary.monthly).map(d => Number(d.recycling)), backgroundColor: '#34d399', borderRadius: 6, borderSkipped: false },
      { label: 'Compost', data: (range === 'week' ? summary.weekly : summary.monthly).map(d => Number(d.compost)), backgroundColor: '#a3e635', borderRadius: 6, borderSkipped: false },
      { label: 'General', data: (range === 'week' ? summary.weekly : summary.monthly).map(d => Number(d.general)), backgroundColor: '#fbbf24', borderRadius: 6, borderSkipped: false },
    ],
  } : null;

  const barOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false, backgroundColor: '#1e3a2f', titleFont: { family: 'Inter' }, bodyFont: { family: 'Inter' }, cornerRadius: 8, padding: 12 } },
    scales: {
      x: { grid: { display: false }, border: { display: false }, ticks: { color: '#94a3b8', font: { size: 11, family: 'Inter' } } },
      y: { grid: { color: '#f1f5f9' }, border: { display: false }, ticks: { color: '#94a3b8', font: { size: 11, family: 'Inter' } } },
    },
  };

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      {/* Mobile overlay */}
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      {/* Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="logo">
            <div className="logo-icon">{Icons.leaf}</div>
            <span className="logo-text">campus<span>loop</span></span>
          </div>
          <button className="collapse-sidebar" onClick={() => setSidebarCollapsed(v => !v)} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>‹</button>
          <button className="mobile-close-sidebar" onClick={() => setSidebarOpen(false)} aria-label="Close navigation menu">{Icons.close}</button>
        </div>

        <div className="campus-select">
          <i className="campus-icon">{Icons.building}</i>
          <div>
            <strong>Lovely Professional University</strong>
            <small>Phagwara · Punjab</small>
          </div>
          <i className="chevron">{Icons.chevronDown}</i>
        </div>

        <span className="nav-section-label">WORKSPACE</span>
        <nav className="nav-list">
          {navItems.map(item => (
            <button key={item.id} className={`nav-btn ${page === item.id ? 'active' : ''}`} onClick={() => { if(item.id==='new-report') startReport(); else setPage(item.id); setSidebarOpen(false); }}>
              <i className="nav-icon">{item.icon}</i>
              <span>{item.label}</span>
              {item.badge > 0 && <span className="nav-badge">{item.badge}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="eco-card">
            <div className="eco-card-icon">{Icons.leaf}</div>
            <strong>Making a greener campus</strong>
            <p>Small actions add up. Thanks for being part of the change.</p>
            <button className="eco-link" onClick={() => setPage('insights')}>
              See our impact <i className="inline-icon">{Icons.arrowRight}</i>
            </button>
          </div>

          <div className="user-profile">
            <div className="user-avatar">{user.name.split(' ').map(s => s[0]).join('').slice(0, 2)}</div>
            <div className="user-info">
              <strong>{user.name}</strong>
              <small>{user.role} · {user.block || 'LPU Campus'}</small>
            </div>
            <button className="logout-btn" onClick={logout} title="Sign out">{Icons.logout}</button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="main-content">
        {/* Top bar */}
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation menu">{Icons.menu}</button>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="bc-sep">/</span>
            <strong>{titles[page]}</strong>
          </div>
          <div className="global-search"><i>{Icons.search}</i><input aria-label="Search campus bins" value={query} onFocus={() => setPage('bins')} onChange={e => { setQuery(e.target.value); setPage('bins'); }} placeholder="Search bins…" /></div>
          <div className="topbar-right">
            <span className="today-date">{new Intl.DateTimeFormat('en', { weekday: 'long', month: 'short', day: 'numeric' }).format(new Date())}</span>
            <div className="notification-wrap"><button className="notification-btn" aria-label={`${openCount} open notifications`} onClick={() => setNotificationOpen(v => !v)}>♧{openCount>0&&<b>{openCount}</b>}</button>{notificationOpen&&<div className="notification-menu"><strong>Needs attention</strong>{openReports.slice(0,4).map(r=><button key={r.id} onClick={()=>{setPage(user.role==='student'?'reports':'collections');setNotificationOpen(false)}}><span className={`bin-dot ${r.priority==='High'?'critical':'warning'}`}/><span>{r.type} · {r.block}<small>{r.binName}</small></span></button>)}{!openReports.length&&<small className="no-notifications">You’re all caught up.</small>}</div>}</div>
            <button className="topbar-avatar" title="Sign out" onClick={logout}>
              {user.name.split(' ').map(s => s[0]).join('').slice(0, 2)}
            </button>
          </div>
        </header>

        <div className="page-content">
          {/* Hero */}
          <section className="hero-section">
            <div className="hero-text">
              <div className="hero-badge"><span className="pulse-dot" /> YOUR CAMPUS, A LITTLE GREENER</div>
              <h1>{page === 'overview' ? <>{getGreeting()}, {user.name.split(' ')[0]}</> : titles[page]}</h1>
              <p className="hero-sub">
                {page === 'overview' ? "Here's what's happening around Lovely Professional University today." :
                  page === 'bins' ? 'Find a nearby bin and check its latest status.' :
                  page === 'reports' ? 'Track community reports and collection progress.' :
                  'See how Lovely Professional University is making progress.'}
              </p>
            </div>
            <button className="btn btn-primary" onClick={() => setModal(true)}>
              <i className="btn-icon">{Icons.plus}</i>
              Report an issue
            </button>
          </section>

          {loadError && (
            <div className="error-banner">
              <i className="inline-icon">{Icons.alert}</i>
              {loadError}
              <button className="btn btn-sm" onClick={refresh}>Try again</button>
            </div>
          )}

          {page === 'overview' && summary?.demo && <div className="demo-banner overview-demo">Demo metrics and fill readings are sample records, not sensor data.</div>}

          {page === 'overview' && <>
          {/* Stats */}
          <section className="stats-row">
            <StatCard icon={Icons.trash} title="Bins on campus" value={summary?.stats.bins ?? 0} note="across campus blocks" color="emerald" delay={0} />
            <StatCard icon={Icons.alert} title="Need attention" value={summary?.stats.attention ?? 0} note={`${openCount} open · ${summary?.stats.scheduled ?? 0} scheduled`} color="amber" delay={80} />
            <StatCard icon={Icons.recycle} title="Collections today" value={reports.filter(r => r.status === 'Completed' && new Date(r.completedAt).toDateString() === new Date().toDateString()).length} note="completed today" color="sky" delay={160} />
            <StatCard icon={Icons.leaf} title="Recycled this month" value={`${Number(summary?.stats.monthly_recycling || 0).toFixed(0)} kg`} note="recorded by housekeeping" color="emerald" delay={240} />
          </section>

          {/* Dashboard grid */}
          <section className="dashboard-grid">
            {/* Map panel */}
            <div className="card card-map">
              <div className="card-header">
                <div>
                  <h2>Campus Bin Map</h2>
                  <p className="card-desc">Find a bin or check its latest status</p>
                </div>
                <button className="btn btn-ghost" onClick={() => setPage('bins')}>View all <i className="inline-icon">{Icons.arrowRight}</i></button>
              </div>
              <div className="map-toolbar">
                <div className="search-input">
                  <i className="search-icon">{Icons.search}</i>
                  <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search bins or locations…" />
                </div>
                <select className="filter-select" value={filter} onChange={e => setFilter(e.target.value)}>
                  <option value="all">All types</option>
                  <option>Recycling</option>
                  <option>General</option>
                  <option>Compost</option>
                </select>
                <select className="filter-select map-extra-filter" value={blockFilter} onChange={e => setBlockFilter(e.target.value)}><option value="all">All blocks</option>{blocks.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
                <select className="filter-select map-extra-filter" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">All levels</option><option value="normal">Normal</option><option value="almost">Almost full</option><option value="critical">Critical</option></select>
              </div>
              <GoogleCampusMap bins={visibleBins} onReport={startReport} onSelect={setSelectedMapBinId} selectedId={selectedMapBinId} />
            </div>

            {/* Reports panel */}
            <div className="card card-reports">
              <div className="card-header">
                <div>
                  <h2>Needs Attention <span className="count-badge">{openCount}</span></h2>
                  <p className="card-desc">Open reports from your community</p>
                </div>
                <button className="btn btn-ghost" onClick={() => setPage('reports')}>All <i className="inline-icon">{Icons.arrowRight}</i></button>
              </div>
              <ReportList reports={openReports.slice(0, 5)} user={user} onStatus={setStatus} />
              <button className="btn btn-outline btn-full" onClick={() => setPage('reports')}>
                View all reports <i className="inline-icon">{Icons.arrowRight}</i>
              </button>
            </div>
          </section>

          {/* Lower grid */}
          <section className="lower-grid">
            {/* Chart */}
            <div className="card card-chart">
              <div className="card-header">
                <div>
                  <h2>Waste Collected</h2>
                  <p className="card-desc">Recorded collection totals by waste stream</p>
                </div>
                <select className="filter-select" value={range} onChange={e => setRange(e.target.value)}>
                  <option value="week">This week</option>
                  <option value="month">This month</option>
                </select>
              </div>
              <div className="chart-kpi">
                <span className="kpi-number">
                  <AnimatedNumber value={Number(summary?.stats[range === 'week' ? 'weekly_kg' : 'monthly_kg'] || 0)} />
                  <small> kg</small>
                </span>
                <span className="kpi-label">From completed collections</span>
              </div>
              <div className="chart-container">
                {barData && <Bar data={barData} options={barOptions} />}
              </div>
              <div className="chart-legend">
                <span><i className="legend-sq bg-emerald" /> Recycling</span>
                <span><i className="legend-sq bg-lime" /> Compost</span>
                <span><i className="legend-sq bg-amber" /> General</span>
              </div>
            </div>

            {/* Leaderboard */}
            <div className="card card-leaderboard">
              <div className="card-header">
                <div>
                  <h2>Block Leaderboard</h2>
                  <p className="card-desc">Recycling champions this month</p>
                </div>
                <i className="trophy-icon">{Icons.trophy}</i>
              </div>
              <div className="leader-list">
                {summary?.leaders.map((item, i) => (
                  <div className={`leader-row ${i === 0 ? 'top' : ''}`} key={item.block}>
                    <span className="leader-rank">{String(i + 1).padStart(2, '0')}</span>
                    <span className="leader-name">{item.block}</span>
                    <div className="leader-bar">
                      <div className="leader-bar-fill" style={{ width: `${Math.max(8, Number(item.score) / (Number(summary.leaders[0]?.score) || 1) * 100)}%` }} />
                    </div>
                    <span className="leader-score"><strong>{Number(item.score).toFixed(0)}</strong> kg</span>
                  </div>
                ))}
              </div>
              <div className="eco-note">
                <i className="inline-icon">{Icons.leaf}</i>
                Together, we're sorting it out.
              </div>
            </div>
          </section>

          {/* Full reports page */}
          {page === 'reports' && (
            <section className="card card-all-reports">
              <div className="card-header">
                <div>
                  <h2>All Reports</h2>
                  <p className="card-desc">Open, scheduled, and completed reports</p>
                </div>
                <button className="btn btn-outline" onClick={refresh}>
                  <i className="inline-icon">{Icons.refresh}</i> Refresh
                </button>
              </div>
              <ReportList reports={reports} user={user} onStatus={setStatus} showStatus />
            </section>
          )}
          </>}

          {page === 'bins' && <BinMapScreen MapView={GoogleCampusMap} bins={visibleBins} blocks={blocks} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} blockFilter={blockFilter} setBlockFilter={setBlockFilter} statusFilter={statusFilter} setStatusFilter={setStatusFilter} onReport={startReport} onFocusBin={setSelectedMapBinId} selectedBinId={selectedMapBinId} />}
          {page === 'collections' && user.role !== 'student' && <CollectionScreen reports={reports} onAction={setStatus} />}
          {page === 'reports' && <ReportsScreen reports={reports} onAction={setStatus} user={user} />}
          {page === 'leaderboard' && <LeaderboardScreen data={leaderboard} period={leaderPeriod} setPeriod={setLeaderPeriod} />}
          {page === 'insights' && <InsightsScreen data={analytics} days={analyticsDays} setDays={setAnalyticsDays} />}
          {page === 'settings' && user.role === 'admin' && <SettingsScreen users={adminUsers} bins={bins} blocks={blocks} onRole={changeRole} onUpdateBin={updateBin} onAddBin={addBin} />}

          <footer className="page-footer">
            <span>CampusLoop</span>
            <span className="footer-sep">·</span>
            <span>Waste less, live more</span>
            <span className="footer-right">PostgreSQL <i className="pulse-dot" /></span>
          </footer>
        </div>
      </main>

      {/* Report modal */}
      {modal && (
        <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setModal(false); }}>
          <div className="modal" role="dialog" aria-modal="true">
            <button className="modal-close-btn" onClick={() => setModal(false)}>{Icons.close}</button>
            <div className="modal-badge">HELP KEEP CAMPUS CLEAN</div>
            <h2>Report a bin issue</h2>
            <p className="modal-desc">Let the facilities team know what needs attention.</p>
            <form onSubmit={submitReport}>
              <div className="input-group">
                <label>What's the issue?</label>
                <select name="type" className="filter-select full">
                  <option>Overflowing</option>
                  <option>Misuse</option>
                  <option>Damaged</option>
                  <option>Missing Bin</option>
                </select>
              </div>
              <div className="input-group">
                <label>Known bin <span className="optional-tag">Optional for missing-bin reports</span></label>
                <select name="binId" value={reportBinId} onChange={e=>{const b=bins.find(item=>item.id===e.target.value);setReportBinId(e.target.value);if(b){setReportBlockId(String(b.blockId||''));setReportLocation({latitude:String(b.latitude),longitude:String(b.longitude)})}else{setReportLocation({latitude:'',longitude:''})}}} className="filter-select full">
                  <option value="">No existing bin / choose location</option>
                  {bins.map(bin => <option value={bin.id} key={bin.id}>{bin.name} · {bin.wasteType}</option>)}
                </select>
              </div>
              <div className="input-group">
                <label>Campus block</label>
                <select name="blockId" value={reportBlockId} onChange={e=>setReportBlockId(e.target.value)} className="filter-select full" required><option value="">Choose a block</option>{blocks.map(b=><option value={b.id} key={b.id}>{b.name}</option>)}</select>
              </div>
              <div className="input-group">
                <label>Building or exact location</label>
                <input name="locationLabel" placeholder="For example: Block 14, east entrance" />
              </div>
              <div className="input-group location-capture">
                <div><label>Location coordinates</label><small>{reportLocation.latitude&&reportLocation.longitude?`${reportLocation.latitude}, ${reportLocation.longitude}`:'Select an existing bin, choose on map, or capture your location.'}</small></div>
                <div className="location-actions"><button type="button" className="btn btn-outline btn-sm" onClick={()=>setLocationPickerOpen(v=>!v)}>{locationPickerOpen?'Close map':'Choose on map'}</button><button type="button" className="btn btn-outline btn-sm" onClick={useMyLocation}>Use my location</button></div>
              </div>
              {locationPickerOpen&&<div className="report-map-picker"><GoogleCampusMap bins={[]} full onLocationSelect={point=>setReportLocation({latitude:point.lat.toFixed(6),longitude:point.lng.toFixed(6)})}/><small>Click the map to place the report pin.</small></div>}
              <div className="input-group">
                <label>Add a photo <span className="optional-tag">Optional · JPEG, PNG, WEBP · 5 MB max</span></label>
                <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" className="file-input" />
              </div>
              <div className="input-group">
                <label>Description <span className="optional-tag">Optional</span></label>
                <textarea name="note" rows="3" placeholder="Add a helpful detail for the team…" />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button>
                <button className="btn btn-primary">Send report <i className="btn-icon">{Icons.arrowRight}</i></button>
              </div>
            </form>
          </div>
        </div>
      )}

      {workflow && (
        <div className="modal-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setWorkflow(null)}}>
          <div className="modal workflow-modal" role="dialog" aria-modal="true" aria-labelledby="workflow-title">
            <button className="modal-close-btn" onClick={()=>setWorkflow(null)} aria-label="Close">{Icons.close}</button>
            <div className="modal-badge">COLLECTION MANAGEMENT · #{String(workflow.report.id).padStart(4,'0')}</div>
            <h2 id="workflow-title">{workflow.status==='Scheduled'?'Schedule collection':'Complete collection'}</h2>
            <p className="modal-desc">{workflow.report.binName} · {workflow.report.block}</p>
            <form onSubmit={submitWorkflow}>
              {workflow.status==='Scheduled' ? <div className="input-group"><label>Collection date and time</label><input name="scheduledAt" type="datetime-local" min={new Date().toISOString().slice(0,16)} defaultValue={new Date(Date.now()+3600000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)} required /></div> : <>
                {!workflow.report.wasteType&&<div className="input-group"><label>Waste category collected</label><select name="wasteType" className="filter-select full"><option value="Recycling">Recyclable</option><option value="Compost">Wet waste</option><option value="General">Dry waste</option></select></div>}
                <div className="input-group"><label>Collected quantity (kg)</label><input name="collectedKg" type="number" min="0" max="100000" step="0.1" placeholder="e.g. 12.5" required /></div>
                <div className="input-group"><label>Completion notes <span className="optional-tag">Optional</span></label><textarea name="completionNote" rows="3" placeholder="Add a collection or resolution note…" /></div>
              </>}
              <div className="modal-actions"><button type="button" className="btn btn-outline" onClick={()=>setWorkflow(null)}>Cancel</button><button className="btn btn-primary">{workflow.status==='Scheduled'?'Schedule':'Save completion'} <i className="btn-icon">{Icons.arrowRight}</i></button></div>
            </form>
          </div>
        </div>
      )}

      {/* Toast */}
      <div className={`toast ${toast ? 'show' : ''}`}>
        <i className="toast-icon">{Icons.check}</i>
        {toast}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
