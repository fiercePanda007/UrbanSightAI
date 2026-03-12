import {
  startTransition,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useState,
  useTransition,
} from 'react'
import TwinScene3D from './components/TwinScene3D'
import './App.css'

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://127.0.0.1:8000'
const LAYER_LABELS = {
  roads: 'road lines',
  drains: 'drain lines',
  rivers: 'river/canal lines',
  waterbodies: 'waterbodies',
  houses: 'houses',
  playgrounds: 'playgrounds',
  parks: 'parks',
  blocked_drain_network: 'blocked segments',
  blocked_drains: 'blocked markers',
  flood_zones: 'flood zones',
  informal_zones: 'informal zones',
}

const DASHBOARD_SUBSECTIONS = [
  {
    id: 'overview',
    label: 'Overview',
    description: 'Neighborhood snapshot, active problems, and ongoing actions.',
  },
  {
    id: 'workflow',
    label: 'Workflow',
    description: 'Intake, standardization, evidence extraction, candidate generation, and policy flow.',
  },
  {
    id: 'policy',
    label: 'Policy',
    description: 'Prioritized micro-works with budget simulation and tradeoffs.',
  },
  {
    id: 'citizen',
    label: 'Citizen',
    description: 'Complaints, chatbot triage, and field-form intake pipeline.',
  },
  {
    id: 'live',
    label: 'Live Ops',
    description: 'Multi-source ingestion, notifications, and update monitoring.',
  },
  {
    id: 'governance',
    label: 'Governance',
    description: 'SDG cards, inter-agency packets, AI components, and audit trail.',
  },
]

const PLANNING_STRATEGIES = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Steady portfolio across impact, equity, urgency, and readiness.',
  },
  {
    id: 'climate_resilience',
    label: 'Climate',
    description: 'Favors flood, drainage, water, and green resilience actions.',
  },
  {
    id: 'equity_first',
    label: 'Equity',
    description: 'Pushes high-need, high-beneficiary work to the front.',
  },
  {
    id: 'fast_delivery',
    label: 'Fast Delivery',
    description: 'Biases toward permit-light, ready-to-move projects.',
  },
]

function App() {
  const [token, setToken] = useState('')
  const [user, setUser] = useState(null)
  const [mode, setMode] = useState('login')
  const [authForm, setAuthForm] = useState({
    username: '',
    password: '',
    role: 'viewer',
  })
  const [wards, setWards] = useState([])
  const [selectedWard, setSelectedWard] = useState(null)
  const [digitalTwin, setDigitalTwin] = useState(null)
  const [digitalTwinScene, setDigitalTwinScene] = useState(null)
  const [workflow, setWorkflow] = useState(null)
  const [sdgCard, setSdgCard] = useState(null)
  const [interagencyPacket, setInteragencyPacket] = useState(null)
  const [aiComponents, setAiComponents] = useState([])
  const [auditTrail, setAuditTrail] = useState([])
  const [notificationFeed, setNotificationFeed] = useState([])
  const [liveResult, setLiveResult] = useState(null)
  const [autoLive, setAutoLive] = useState(false)
  const [liveConfig, setLiveConfig] = useState({
    citizen_reports: 3,
    odk_forms: 2,
    sensor_pulses: 1,
  })
  const [worklist, setWorklist] = useState([])
  const [scenario, setScenario] = useState(null)
  const [reports, setReports] = useState([])
  const [budget, setBudget] = useState(9)
  const [planningStrategy, setPlanningStrategy] = useState('balanced')
  const [groundMode, setGroundMode] = useState('satellite-sim')
  const [activeSubsection, setActiveSubsection] = useState('overview')
  const [reportText, setReportText] = useState('')
  const [odkForm, setOdkForm] = useState({
    text: '',
    issue_type: 'auto',
    severity: 'medium',
    location_hint: '',
    reporter_name: '',
  })
  const [classified, setClassified] = useState(null)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, startLoading] = useTransition()
  const deferredReportText = useDeferredValue(reportText)

  const authedHeaders = token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' }

  async function request(path, options = {}) {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...authedHeaders,
        ...(options.headers ?? {}),
      },
    })
    if (!response.ok) {
      const body = await response.text()
      throw new Error(body || `Request failed: ${response.status}`)
    }
    const contentType = response.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      return response.json()
    }
    return response
  }

  const loadWardsEvent = useEffectEvent(async () => {
    const wardRows = await request('/api/wards')
    startTransition(() => {
      setWards(wardRows)
      if (!selectedWard && wardRows.length > 0) {
        setSelectedWard(wardRows[0].id)
      }
    })
  })

  async function loadWardData(
    wardId,
    currentBudget = budget,
    currentStrategy = planningStrategy
  ) {
    if (!wardId) {
      return
    }
    startLoading(async () => {
      try {
        const [
          twin,
          scene,
          workflowSummary,
          top,
          sim,
          latestReports,
          card,
          packet,
          components,
          audit,
          notifications,
        ] = await Promise.all([
          request(`/api/wards/${wardId}/digital-twin`),
          request(`/api/wards/${wardId}/digital-twin-scene`),
          request(`/api/wards/${wardId}/workflow`),
          request(`/api/wards/${wardId}/top-worklist?top_n=10`),
          request(
            `/api/wards/${wardId}/scenario?budget_lakh=${currentBudget}&strategy=${currentStrategy}`
          ),
          request(`/api/reports?ward_id=${wardId}&limit=12`),
          request(`/api/wards/${wardId}/sdg11-card`),
          request(`/api/wards/${wardId}/interagency-packet`),
          request('/api/ai-components'),
          request(`/api/audit-trail?ward_id=${wardId}&limit=20`),
          request(`/api/wards/${wardId}/notification-feed?limit=25`),
        ])
        setDigitalTwin(twin)
        setDigitalTwinScene(scene)
        setWorkflow(workflowSummary)
        setSdgCard(card)
        setInteragencyPacket(packet)
        setAiComponents(components)
        setAuditTrail(audit)
        setNotificationFeed(notifications)
        setWorklist(top.items || [])
        setScenario(sim)
        setReports(latestReports)
        setError('')
      } catch (err) {
        setError(String(err.message || err))
      }
    })
  }

  const syncWardData = useEffectEvent((wardId, currentBudget, currentStrategy) => {
    loadWardData(wardId, currentBudget, currentStrategy)
  })

  async function handleAuthSubmit(event) {
    event.preventDefault()
    setError('')
    setInfo('')
    try {
      if (mode === 'register') {
        await request('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(authForm),
        })
        setInfo('Registration complete. Please log in with your credentials.')
        setMode('login')
        return
      }
      const loginRes = await request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: authForm.username,
          password: authForm.password,
        }),
      })
      setToken(loginRes.access_token)
      setUser({ username: loginRes.username, role: loginRes.role })
    } catch (err) {
      setError(String(err.message || err))
    }
  }

  async function classifyCurrentText() {
    if (!deferredReportText || !selectedWard) {
      return
    }
    try {
      const prediction = await request('/api/reports/classify', {
        method: 'POST',
        body: JSON.stringify({
          ward_id: selectedWard,
          text: deferredReportText,
          language: 'mixed',
        }),
      })
      setClassified(prediction)
    } catch (err) {
      setError(String(err.message || err))
    }
  }

  async function submitReport() {
    if (!reportText || !selectedWard) {
      return
    }
    try {
      await request('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          ward_id: selectedWard,
          text: reportText,
          language: 'mixed',
        }),
      })
      setReportText('')
      setClassified(null)
      await loadWardData(selectedWard, budget)
    } catch (err) {
      setError(String(err.message || err))
    }
  }

  async function submitOdkForm() {
    if (!selectedWard || !odkForm.text.trim()) {
      return
    }
    try {
      await request('/api/reports/odk-submit', {
        method: 'POST',
        body: JSON.stringify({
          ward_id: selectedWard,
          text: odkForm.text,
          language: 'mixed',
          issue_type: odkForm.issue_type,
          location_hint: odkForm.location_hint,
          reporter_name: odkForm.reporter_name,
          severity: odkForm.severity,
        }),
      })
      setOdkForm({
        text: '',
        issue_type: 'auto',
        severity: 'medium',
        location_hint: '',
        reporter_name: '',
      })
      await loadWardData(selectedWard, budget)
    } catch (err) {
      setError(String(err.message || err))
    }
  }

  async function runScenario() {
    if (!selectedWard) {
      return
    }
    try {
      const sim = await request(
        `/api/wards/${selectedWard}/scenario?budget_lakh=${budget}&strategy=${planningStrategy}`
      )
      setScenario(sim)
    } catch (err) {
      setError(String(err.message || err))
    }
  }

  async function runLiveIngest() {
    if (!selectedWard) {
      return
    }
    try {
      const result = await request(`/api/wards/${selectedWard}/live-ingest`, {
        method: 'POST',
        body: JSON.stringify(liveConfig),
      })
      setLiveResult(result)
      await loadWardData(selectedWard, budget)
    } catch (err) {
      setError(String(err.message || err))
    }
  }

  async function downloadExport(path, filename) {
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })
      if (!response.ok) {
        throw new Error(`Export failed: ${response.status}`)
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(String(err.message || err))
    }
  }

  useEffect(() => {
    if (!token) {
      return
    }
    loadWardsEvent()
  }, [token])

  useEffect(() => {
    if (!token || !selectedWard) {
      return
    }
    syncWardData(selectedWard, budget, planningStrategy)
  }, [token, selectedWard, budget, planningStrategy])

  const autoLiveTick = useEffectEvent(async () => {
    await runLiveIngest()
  })

  useEffect(() => {
    if (!token || !selectedWard || !autoLive) {
      return undefined
    }
    const intervalId = window.setInterval(() => {
      autoLiveTick()
    }, 30000)
    return () => window.clearInterval(intervalId)
  }, [
    token,
    selectedWard,
    autoLive,
    liveConfig.citizen_reports,
    liveConfig.odk_forms,
    liveConfig.sensor_pulses,
  ])

  if (!token || !user) {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <h1>UrbanSightAI Pilot</h1>
          <p>Data-driven governance for resilient city planning.</p>
          <div className="mode-toggle">
            <button
              className={mode === 'login' ? 'active' : ''}
              onClick={() => setMode('login')}
            >
              Login
            </button>
            <button
              className={mode === 'register' ? 'active' : ''}
              onClick={() => setMode('register')}
            >
              Register
            </button>
          </div>
          <form onSubmit={handleAuthSubmit} className="auth-form">
            <input
              placeholder="Username"
              value={authForm.username}
              onChange={(event) =>
                setAuthForm({ ...authForm, username: event.target.value })
              }
              required
            />
            <input
              type="password"
              placeholder="Password"
              value={authForm.password}
              onChange={(event) =>
                setAuthForm({ ...authForm, password: event.target.value })
              }
              required
            />
            {mode === 'register' && (
              <select
                value={authForm.role}
                onChange={(event) =>
                  setAuthForm({ ...authForm, role: event.target.value })
                }
              >
                <option value="viewer">viewer</option>
                <option value="enumerator">enumerator</option>
                <option value="planner">planner</option>
              </select>
            )}
            <button type="submit">
              {mode === 'login' ? 'Enter Dashboard' : 'Create Account'}
            </button>
          </form>
          <small className="hint">
            Default planner login: <code>planner / pilot123</code>
          </small>
          {info && <p className="status ok">{info}</p>}
          {error && <p className="status err">{error}</p>}
        </section>
      </main>
    )
  }

  const wardSummary = wards.find((ward) => ward.id === selectedWard)
  const layerSummary = digitalTwinScene?.layers?.summary ?? {}
  const displayedScores = digitalTwinScene?.scores ?? digitalTwin?.indicators
  const activeSubsectionMeta =
    DASHBOARD_SUBSECTIONS.find((section) => section.id === activeSubsection) ??
    DASHBOARD_SUBSECTIONS[0]
  const activeStrategyMeta =
    PLANNING_STRATEGIES.find((strategy) => strategy.id === planningStrategy) ??
    PLANNING_STRATEGIES[0]

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <h2>UrbanSightAI</h2>
          <p>
            {user.username} ({user.role}) | {loading ? 'Updating…' : 'Live'}
          </p>
        </div>
        <div className="actions">
          <button
            onClick={() => {
              setToken('')
              setUser(null)
              setDigitalTwin(null)
              setDigitalTwinScene(null)
              setWorkflow(null)
              setSdgCard(null)
              setInteragencyPacket(null)
              setAiComponents([])
              setAuditTrail([])
              setNotificationFeed([])
              setLiveResult(null)
              setAutoLive(false)
              setWorklist([])
              setReports([])
              setScenario(null)
              setPlanningStrategy('balanced')
              setActiveSubsection('overview')
            }}
          >
            Logout
          </button>
        </div>
      </header>

      <section className="hero">
        <div className="ward-picker">
          <h3>Ward Selector</h3>
          <select
            value={selectedWard ?? ''}
            onChange={(event) => setSelectedWard(Number(event.target.value))}
          >
            {wards.map((ward) => (
              <option key={ward.id} value={ward.id}>
                {ward.code} - {ward.name}
              </option>
            ))}
          </select>
          <p className="stamp">
            Last update:{' '}
            {wardSummary?.last_updated
              ? new Date(wardSummary.last_updated).toLocaleString()
              : '-'}
          </p>
          <div className="sdg-chip">SDG-11 Score: {wardSummary?.sdg11_score?.toFixed(2)}</div>
        </div>

        <div className="twin-map">
          <h3>Ward-Level 3D Digital Twin</h3>
          <div className="map-style-toggle">
            <button
              type="button"
              className={groundMode === 'satellite-sim' ? 'active' : ''}
              onClick={() => setGroundMode('satellite-sim')}
            >
              Simulated Satellite
            </button>
            <button
              type="button"
              className={groundMode === 'stylized' ? 'active' : ''}
              onClick={() => setGroundMode('stylized')}
            >
              Stylized Terrain
            </button>
          </div>
          <TwinScene3D
            key={
              digitalTwinScene?.data_sources?.generated_at ??
              digitalTwinScene?.ward?.id ??
              selectedWard ??
              'scene'
            }
            data={digitalTwinScene}
            groundMode={groundMode}
          />
          {displayedScores && (
            <div className="metric-grid">
              <article>
                <span>Informal Area</span>
                <strong>{displayedScores.informal_area_pct.toFixed(1)}%</strong>
              </article>
              <article>
                <span>Blocked Drain Count</span>
                <strong>{displayedScores.blocked_drain_count}</strong>
              </article>
              <article>
                <span>Green Deficit Index</span>
                <strong>{displayedScores.green_deficit_index.toFixed(2)}</strong>
              </article>
              <article>
                <span>Exposed Population</span>
                <strong>{displayedScores.exposed_population.toLocaleString()}</strong>
              </article>
            </div>
          )}
          <div className="layer-badges">
            {Object.entries(layerSummary).map(([label, count]) => (
              <span key={label}>
                {LAYER_LABELS[label] ?? label.replaceAll('_', ' ')}: {count}
              </span>
            ))}
          </div>
          <div className="map-legend">
            <span className="map-key">
              <i className="map-dot road" />
              Roads
            </span>
            <span className="map-key">
              <i className="map-dot drain" />
              Drains
            </span>
            <span className="map-key">
              <i className="map-dot river" />
              Rivers/Canals
            </span>
            <span className="map-key">
              <i className="map-dot water" />
              Waterbodies
            </span>
            <span className="map-key">
              <i className="map-dot informal" />
              Informal Area
            </span>
            <span className="map-key">
              <i className="map-dot flood" />
              Flood Risk
            </span>
            <span className="map-key">
              <i className="map-dot blocked" />
              Blocked Network (Red)
            </span>
          </div>
          <p className="tiny-note">
            Risk overlays: {digitalTwinScene?.layers?.blocked_drains?.length ?? 0} blocked drains,{' '}
            {digitalTwinScene?.layers?.rivers?.length ?? 0} river/canal segments,{' '}
            {digitalTwinScene?.layers?.flood_zones?.length ?? 0} flood exposure zones,{' '}
            {digitalTwinScene?.layers?.informal_zones?.length ?? 0} informal-settlement clusters.
          </p>
          {digitalTwinScene?.data_sources && (
            <div className="source-box">
              <strong>Public Source Attribution</strong>
              <p>
                Boundaries: {digitalTwinScene.data_sources.boundaries_source} | Map features:{' '}
                {digitalTwinScene.data_sources.map_features_source}
              </p>
              <p>
                Weather: {digitalTwinScene.data_sources.weather_source} (
                {digitalTwinScene.data_sources.weather_status}) | Rainfall{' '}
                {digitalTwinScene.data_sources.rainfall_mm?.toFixed?.(2) ?? '-'} mm | Temp{' '}
                {digitalTwinScene.data_sources.temperature_c?.toFixed?.(1) ?? '-'} C
              </p>
              <p>
                River segments: {digitalTwinScene.data_sources.river_segments} | Weather observed:{' '}
                {digitalTwinScene.data_sources.weather_observed_at
                  ? new Date(digitalTwinScene.data_sources.weather_observed_at).toLocaleString()
                  : 'Unavailable'}
              </p>
            </div>
          )}
          {(digitalTwinScene?.integrity_notes?.length ?? 0) > 0 && (
            <div className="integrity-box">
              <strong>Consistency Notes</strong>
              <ul className="report-list compact-list">
                {digitalTwinScene.integrity_notes.map((note, index) => (
                  <li key={`integrity-${index}`}>
                    <p>{note}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      <section className="subsection-nav">
        {DASHBOARD_SUBSECTIONS.map((section) => (
          <button
            key={section.id}
            type="button"
            className={activeSubsection === section.id ? 'active' : ''}
            onClick={() => setActiveSubsection(section.id)}
          >
            <strong>{section.label}</strong>
            <span>{section.description}</span>
          </button>
        ))}
      </section>

      <section className="subsection-head">
        <h3>{activeSubsectionMeta.label}</h3>
        <p>{activeSubsectionMeta.description}</p>
      </section>

      {activeSubsection === 'overview' && (
        <section className="content-grid">
          <article className="panel">
            <h3>Neighborhood Problems</h3>
            <div className="problem-list">
              {(digitalTwinScene?.problems ?? []).map((problem) => (
                <div key={problem.issue} className="problem-item">
                  <strong>{problem.issue}</strong>
                  <span className={`sev ${problem.severity}`}>{problem.severity}</span>
                  <p>{problem.summary}</p>
                </div>
              ))}
            </div>
          </article>

          <article className="panel">
            <h3>Actions Taken / Pipeline</h3>
            <div className="action-list">
              {(digitalTwinScene?.actions_taken ?? []).map((action) => (
                <div key={action.intervention_id} className="action-item">
                  <strong>{action.title}</strong>
                  <span>
                    {action.status} ({action.progress_pct}%)
                  </span>
                  <p>
                    {action.agency} | Cost {action.estimated_cost_lakh.toFixed(2)} lakh |{' '}
                    {action.expected_beneficiaries} beneficiaries
                  </p>
                </div>
              ))}
            </div>
          </article>
        </section>
      )}

      {activeSubsection === 'workflow' && (
        <>
          <section className="content-grid">
            <article className="panel">
              <h3>End-to-End Workflow Status</h3>
              <p className="tiny-note">
                Workflow complete:{' '}
                <strong>{workflow?.workflow_complete ? 'yes' : 'needs attention'}</strong>
              </p>
              <div className="workflow-stage-grid">
                {(workflow?.stages ?? []).map((stage) => (
                  <article key={stage.id} className="workflow-stage-card">
                    <div className="workflow-stage-head">
                      <strong>{stage.title}</strong>
                      <span className={`sev ${stage.status}`}>{stage.status}</span>
                    </div>
                    <p>{stage.summary}</p>
                    <div className="workflow-metrics">
                      {Object.entries(stage.metrics ?? {}).map(([key, value]) => (
                        <div key={`${stage.id}-${key}`}>
                          <span>{key.replaceAll('_', ' ')}</span>
                          <strong>{typeof value === 'number' ? value.toFixed?.(2) ?? value : value}</strong>
                        </div>
                      ))}
                    </div>
                    <ul className="report-list compact-list">
                      {(stage.details ?? []).map((detail, index) => (
                        <li key={`${stage.id}-detail-${index}`}>
                          <p>{detail}</p>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </article>

            <article className="panel">
              <h3>Source Inventory & Provenance</h3>
              <ul className="report-list source-list">
                {(workflow?.source_inventory ?? []).map((source) => (
                  <li key={source.name} className="source-item">
                    <div className="workflow-stage-head">
                      <strong>{source.name}</strong>
                      <span className={`sev ${source.status}`}>{source.status}</span>
                    </div>
                    <p>
                      {source.kind} | {source.records} records
                    </p>
                    <p>Provenance: {source.provenance}</p>
                    <p>{source.notes}</p>
                    <p>
                      Last updated:{' '}
                      {source.last_updated
                        ? new Date(source.last_updated).toLocaleString()
                        : 'Unavailable'}
                    </p>
                  </li>
                ))}
              </ul>
            </article>
          </section>

          <section className="content-grid">
            <article className="panel">
              <h3>Auto-Generated Candidate Micro-Works</h3>
              <div className="reasoning-list workflow-candidates">
                {(workflow?.candidate_micro_works ?? []).map((item) => (
                  <article key={item.title} className="reasoning-item">
                    <strong>{item.title}</strong>
                    <p>
                      {item.category} | {item.agency} | Cost {Number(item.rough_cost_lakh).toFixed(2)} lakh
                    </p>
                    <p>
                      Expected beneficiaries {item.expected_beneficiaries} | Permit:{' '}
                      {item.permit_required ? 'yes' : 'no'}
                    </p>
                    <p>Trigger: {item.trigger_metric}</p>
                    <p>{item.rationale}</p>
                    <p>Evidence: {(item.evidence_sources ?? []).join(' | ')}</p>
                  </article>
                ))}
              </div>
            </article>

            <article className="panel">
              <h3>Candidate to Ranker Mapping</h3>
              <div className="reasoning-list workflow-candidates">
                {(workflow?.candidate_micro_works ?? []).map((item) => (
                  <article key={`${item.title}-mapped`} className="reasoning-item">
                    <strong>{item.title}</strong>
                    {item.mapped_intervention_id ? (
                      <>
                        <p>Mapped intervention: {item.mapped_intervention_title}</p>
                        <p>
                          Ranked score: {Number(item.mapped_ranking_score ?? 0).toFixed(3)} | ID{' '}
                          {item.mapped_intervention_id}
                        </p>
                      </>
                    ) : (
                      <p>No direct intervention match was available in the current ranked library.</p>
                    )}
                  </article>
                ))}
              </div>
            </article>
          </section>
        </>
      )}

      {activeSubsection === 'policy' && (
        <>
          <section className="content-grid">
            <article className="panel">
              <h3>AI Prioritization Top-10</h3>
              <table>
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Cost (lakh)</th>
                    <th>People</th>
                    <th>CI</th>
                    <th>Impact/lakh</th>
                    <th>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {worklist.map((item) => (
                    <tr key={item.id}>
                      <td>{item.title}</td>
                      <td>{item.estimated_cost_lakh.toFixed(2)}</td>
                      <td>{item.expected_beneficiaries}</td>
                      <td>
                        {item.beneficiary_ci_low} - {item.beneficiary_ci_high}
                      </td>
                      <td>{item.impact_per_lakh.toFixed(1)}</td>
                      <td>{item.ranking_score.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="row-actions">
                <button
                  disabled={user.role === 'viewer'}
                  onClick={() =>
                    downloadExport(
                      `/api/exports/wards/${selectedWard}/worklist.csv`,
                      `ward_${selectedWard}_worklist.csv`
                    )
                  }
                >
                  Export CSV
                </button>
                <button
                  disabled={user.role !== 'planner'}
                  onClick={() =>
                    downloadExport(
                      `/api/exports/wards/${selectedWard}/policy-memo.pdf?budget_lakh=${budget}&strategy=${planningStrategy}`,
                      `ward_${selectedWard}_policy_memo.pdf`
                    )
                  }
                >
                  Export Policy PDF
                </button>
              </div>
            </article>

            <article className="panel">
              <h3>Planner Strategy Simulator</h3>
              <div className="planner-toolbar">
                <div className="strategy-pills">
                  {PLANNING_STRATEGIES.map((strategy) => (
                    <button
                      key={strategy.id}
                      type="button"
                      className={`strategy-pill ${
                        planningStrategy === strategy.id ? 'active' : ''
                      }`}
                      onClick={() => setPlanningStrategy(strategy.id)}
                    >
                      <strong>{strategy.label}</strong>
                      <span>{strategy.description}</span>
                    </button>
                  ))}
                </div>
                <div className="subpanel">
                  <label>Budget: {budget.toFixed(1)} lakh BDT</label>
                  <input
                    type="range"
                    min="1"
                    max="20"
                    step="0.5"
                    value={budget}
                    onChange={(event) => setBudget(Number(event.target.value))}
                  />
                  <div className="row-actions">
                    <button onClick={runScenario}>Refresh Scenario</button>
                    <span className="pill-note">
                      Active strategy: {scenario?.strategy_label ?? activeStrategyMeta.label}
                    </span>
                  </div>
                </div>
              </div>
              <p className="tiny-note scenario-description">
                {scenario?.strategy_description ?? activeStrategyMeta.description}
              </p>
              {scenario && (
                <>
                  <p className="scenario-meta">
                    Selected projects: {scenario.selected_projects.length}, Used budget:{' '}
                    {scenario.used_budget_lakh.toFixed(2)} / {scenario.budget_lakh.toFixed(2)} lakh,
                    Impacted households: {scenario.impacted_households}, Estimated SDG-11 gain:{' '}
                    {scenario.estimated_sdg11_gain.toFixed(2)}
                  </p>
                  <div className="summary-strip">
                    <div className="summary-card">
                      <span>Budget Utilization</span>
                      <strong>
                        {Number(
                          scenario.portfolio_summary?.budget_utilization_pct ?? 0
                        ).toFixed(1)}
                        %
                      </strong>
                    </div>
                    <div className="summary-card">
                      <span>Permit Share</span>
                      <strong>
                        {Number(
                          scenario.portfolio_summary?.permit_share_pct ?? 0
                        ).toFixed(1)}
                        %
                      </strong>
                    </div>
                    <div className="summary-card">
                      <span>Climate Share</span>
                      <strong>
                        {Number(
                          scenario.portfolio_summary?.climate_share_pct ?? 0
                        ).toFixed(1)}
                        %
                      </strong>
                    </div>
                    <div className="summary-card">
                      <span>Critical Path</span>
                      <strong>{scenario.portfolio_summary?.critical_path_months ?? 0} mo</strong>
                    </div>
                    <div className="summary-card">
                      <span>Readiness</span>
                      <strong>
                        {Number(scenario.portfolio_summary?.readiness_score ?? 0).toFixed(3)}
                      </strong>
                    </div>
                    <div className="summary-card">
                      <span>Delivery Risk</span>
                      <strong>{String(scenario.portfolio_summary?.delivery_risk ?? '-')}</strong>
                    </div>
                  </div>
                  <div className="weight-grid">
                    {[
                      ['strategy label', scenario.strategy_label],
                      ['reserve lakh', scenario.decision_basis?.reserve_lakh],
                      ['opex cap lakh', scenario.decision_basis?.opex_cap_lakh],
                      ['agency capacity', scenario.decision_basis?.agency_capacity_per_agency],
                      ['permit share cap', scenario.decision_basis?.permit_share_cap],
                      ['timeline months', scenario.decision_basis?.target_timeline_months],
                    ].map(([key, value]) => (
                      <div key={key}>
                        <span>{key}</span>
                        <strong>
                          {typeof value === 'number' ? value.toFixed(3) : String(value)}
                        </strong>
                      </div>
                    ))}
                  </div>
                  <div className="reasoning-list">
                    {(scenario.selected_reasoning ?? []).map((item) => (
                      <article key={item.intervention_id} className="reasoning-item">
                        <strong>{item.title}</strong>
                        <p>
                          Cost {Number(item.estimated_cost_lakh).toFixed(2)} lakh | Beneficiaries{' '}
                          {item.expected_beneficiaries} (CI {item.beneficiary_ci_low} -{' '}
                          {item.beneficiary_ci_high})
                        </p>
                        <p>
                          Utility {Number(item.utility_score).toFixed(3)} | Utility density{' '}
                          {Number(item.utility_density).toFixed(3)} | Readiness{' '}
                          {Number(item.readiness_norm ?? 0).toFixed(3)}
                        </p>
                        <p>{(item.reasons ?? []).join(' | ')}</p>
                      </article>
                    ))}
                  </div>
                  <div className="counterfactuals">
                    {scenario.counterfactuals.map((item) => (
                      <div key={`${scenario.strategy_profile}-${item.budget_lakh}`}>
                        <span>{item.budget_lakh.toFixed(1)} lakh</span>
                        <strong>{item.impacted_households.toFixed(0)} households</strong>
                        <p>
                          Projects {Number(item.projects ?? 0).toFixed(0)} | Used{' '}
                          {Number(item.used_budget_lakh ?? 0).toFixed(1)} lakh | Timeline{' '}
                          {Number(item.avg_timeline_months ?? 0).toFixed(1)} mo
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </article>
          </section>

          {scenario && (
            <section className="content-grid">
              <article className="panel">
                <h3>Agency Load & Execution Roadmap</h3>
                <div className="agency-load-grid">
                  {(scenario.agency_load ?? []).map((item) => (
                    <div key={item.agency} className="agency-card">
                      <strong>{item.agency}</strong>
                      <p>
                        {item.projects} projects | {Number(item.share_pct).toFixed(1)}% of budget
                      </p>
                      <p>
                        Budget {Number(item.budget_lakh).toFixed(2)} lakh | OPEX{' '}
                        {Number(item.opex_lakh).toFixed(2)} lakh
                      </p>
                      <p>
                        Avg timeline {Number(item.avg_timeline_months).toFixed(1)} mo | Permits{' '}
                        {item.permit_projects}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="roadmap-list">
                  {(scenario.implementation_roadmap ?? []).map((step) => (
                    <article key={step.intervention_id} className="roadmap-item">
                      <div className="workflow-stage-head">
                        <strong>{step.title}</strong>
                        <span className={`sev ${step.delivery_status}`}>{step.phase}</span>
                      </div>
                      <p className="roadmap-meta">
                        {step.agency} | {step.category} | Month {step.start_month} to{' '}
                        {step.end_month}
                      </p>
                      <p>{step.dependency}</p>
                    </article>
                  ))}
                </div>
              </article>

              <article className="panel">
                <h3>Planner Alerts, Deferred Options & Strategy Compare</h3>
                <div className="alert-list">
                  {(scenario.tradeoff_alerts ?? []).map((alert, index) => (
                    <div key={`${alert.topic}-${index}`} className={`alert-item ${alert.severity}`}>
                      <strong>{alert.topic}</strong>
                      <p>{alert.message}</p>
                    </div>
                  ))}
                </div>
                <div className="reasoning-list">
                  {(scenario.deferred_projects ?? []).map((item) => (
                    <article key={item.intervention_id} className="reasoning-item">
                      <strong>{item.title}</strong>
                      <p>
                        {item.category} | {item.agency} | Cost{' '}
                        {Number(item.estimated_cost_lakh).toFixed(2)} lakh
                      </p>
                      <p>
                        Utility density {Number(item.utility_density).toFixed(3)} | Constraint:{' '}
                        {item.primary_constraint}
                      </p>
                      <p>{item.action_hint}</p>
                    </article>
                  ))}
                </div>
                <div className="compare-grid">
                  {(scenario.strategy_comparison ?? []).map((item) => (
                    <div
                      key={item.strategy}
                      className={`compare-card ${
                        item.strategy === scenario.strategy_profile ? 'active' : ''
                      }`}
                    >
                      <strong>{item.label}</strong>
                      <p>
                        {item.selected_projects} projects | Used{' '}
                        {Number(item.used_budget_lakh).toFixed(2)} lakh
                      </p>
                      <p>
                        HH {item.impacted_households} | SDG gain{' '}
                        {Number(item.estimated_sdg11_gain).toFixed(2)}
                      </p>
                      <p>
                        Timeline {Number(item.avg_timeline_months).toFixed(1)} mo | Permit{' '}
                        {Number(item.permit_share_pct).toFixed(1)}%
                      </p>
                    </div>
                  ))}
                </div>
              </article>
            </section>
          )}
        </>
      )}

      {activeSubsection === 'citizen' && (
        <section className="content-grid">
          <article className="panel">
            <h3>AI Governance Chatbot (Civic NLP)</h3>
            <textarea
              rows="5"
              placeholder="Write complaint in Bangla/English (e.g., ড্রেন বন্ধ, পানি জমছে)"
              value={reportText}
              onChange={(event) => setReportText(event.target.value)}
            />
            <div className="row-actions">
              <button onClick={classifyCurrentText}>Classify</button>
              <button disabled={user.role === 'viewer'} onClick={submitReport}>
                Submit to Field Data Pipe
              </button>
            </div>
            {classified && (
              <div className="prediction">
                <span>Category: {classified.category}</span>
                <span>Confidence: {classified.confidence.toFixed(2)}</span>
                <span>Priority Weight: {classified.priority_weight.toFixed(2)}</span>
              </div>
            )}
            <div className="subpanel">
              <h4>ODK/KoBo Field Form Pipe</h4>
              <div className="form-grid">
                <input
                  placeholder="Location hint (road/block)"
                  value={odkForm.location_hint}
                  onChange={(event) =>
                    setOdkForm({ ...odkForm, location_hint: event.target.value })
                  }
                />
                <input
                  placeholder="Enumerator name"
                  value={odkForm.reporter_name}
                  onChange={(event) =>
                    setOdkForm({ ...odkForm, reporter_name: event.target.value })
                  }
                />
              </div>
              <div className="form-grid">
                <select
                  value={odkForm.issue_type}
                  onChange={(event) =>
                    setOdkForm({ ...odkForm, issue_type: event.target.value })
                  }
                >
                  <option value="auto">Auto classify</option>
                  <option value="blocked_drain">blocked_drain</option>
                  <option value="flooding">flooding</option>
                  <option value="waste">waste</option>
                  <option value="road_damage">road_damage</option>
                  <option value="water_supply">water_supply</option>
                </select>
                <select
                  value={odkForm.severity}
                  onChange={(event) =>
                    setOdkForm({ ...odkForm, severity: event.target.value })
                  }
                >
                  <option value="low">low</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                  <option value="critical">critical</option>
                </select>
              </div>
              <textarea
                rows="3"
                placeholder="Enumerator note"
                value={odkForm.text}
                onChange={(event) => setOdkForm({ ...odkForm, text: event.target.value })}
              />
              <button disabled={user.role === 'viewer'} onClick={submitOdkForm}>
                Submit ODK/KoBo Record
              </button>
            </div>
          </article>

          <article className="panel">
            <h3>Recent Citizen Signals & Hotspots</h3>
            <ul className="report-list">
              {(digitalTwinScene?.hotspots ?? []).map((spot, index) => (
                <li key={`${spot.issue}-${index}`}>
                  <strong>{spot.issue}</strong>
                  <p>
                    {spot.severity} | source: {spot.source}
                  </p>
                </li>
              ))}
              {reports.map((report) => (
                <li key={`report-${report.id}`}>
                  <strong>{report.category}</strong>
                  <p>{report.text}</p>
                </li>
              ))}
            </ul>
          </article>
        </section>
      )}

      {activeSubsection === 'live' && (
        <section className="content-grid">
          <article className="panel">
            <h3>Live Data Fusion Console</h3>
            <p className="tiny-note">
              Simulates source updates (citizen portal + ODK/KoBo + sensor pulses), then reruns
              ranking.
            </p>
            <div className="form-grid">
              <label>
                Citizen reports
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={liveConfig.citizen_reports}
                  onChange={(event) =>
                    setLiveConfig({
                      ...liveConfig,
                      citizen_reports: Number(event.target.value),
                    })
                  }
                />
              </label>
              <label>
                ODK forms
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={liveConfig.odk_forms}
                  onChange={(event) =>
                    setLiveConfig({
                      ...liveConfig,
                      odk_forms: Number(event.target.value),
                    })
                  }
                />
              </label>
              <label>
                Sensor pulses
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={liveConfig.sensor_pulses}
                  onChange={(event) =>
                    setLiveConfig({
                      ...liveConfig,
                      sensor_pulses: Number(event.target.value),
                    })
                  }
                />
              </label>
            </div>
            <div className="row-actions">
              <button disabled={user.role === 'viewer'} onClick={runLiveIngest}>
                Ingest Live Data + Rerun
              </button>
              <label className="auto-live-toggle">
                <input
                  type="checkbox"
                  checked={autoLive}
                  onChange={(event) => setAutoLive(event.target.checked)}
                />
                Auto-refresh every 30s
              </label>
            </div>
            {liveResult && (
              <div className="live-summary">
                <p>
                  Updated: {new Date(liveResult.triggered_at).toLocaleString()} | Flood risk{' '}
                  {liveResult.updated_indicators.flood_risk_index.toFixed(3)} | Blocked drains{' '}
                  {liveResult.updated_indicators.blocked_drain_count}
                </p>
                <ul className="report-list">
                  {liveResult.sources.map((source, index) => (
                    <li key={`${source.source}-${index}`}>
                      <strong>{source.source}</strong>
                      <p>
                        {source.records_ingested} records | {source.note}
                      </p>
                    </li>
                  ))}
                </ul>
              <p className="tiny-note">
                Top-rank changes: {(liveResult.top_changes ?? []).join(' | ')}
              </p>
              {liveResult.live_weather && (
                <p className="tiny-note">
                  Open-Meteo ({liveResult.live_weather.status}): rainfall{' '}
                  {liveResult.live_weather.rainfall_mm?.toFixed?.(2) ?? '-'} mm, temperature{' '}
                  {liveResult.live_weather.temperature_c?.toFixed?.(1) ?? '-'} C, wind{' '}
                  {liveResult.live_weather.wind_speed_kmh?.toFixed?.(1) ?? '-'} km/h.
                </p>
              )}
            </div>
          )}
        </article>

          <article className="panel">
            <h3>Notification / Stakeholder Flow Console</h3>
            <ul className="report-list">
              {notificationFeed.map((event) => (
                <li key={`notif-${event.id}`} className="notif-item">
                  <div className="notif-head">
                    <strong>{event.source}</strong>
                    <span className={`notif-sev ${event.severity}`}>{event.severity}</span>
                  </div>
                  <p>{event.message}</p>
                  <p>{new Date(event.timestamp).toLocaleString()}</p>
                </li>
              ))}
            </ul>
          </article>
        </section>
      )}

      {activeSubsection === 'governance' && (
        <>
          <section className="content-grid">
            <article className="panel">
              <h3>SDG-11 Governance Card</h3>
              {sdgCard ? (
                <>
                  <p>
                    Overall score: <strong>{sdgCard.overall_score.toFixed(2)}</strong>
                  </p>
                  <div className="problem-list">
                    {sdgCard.targets.map((target) => (
                      <div key={target.target} className="problem-item">
                        <strong>{target.target}</strong>
                        <span className={`sev ${target.status}`}>{target.status}</span>
                        <p>
                          Score {target.score.toFixed(1)} | {target.evidence}
                        </p>
                      </div>
                    ))}
                  </div>
                  <p>{sdgCard.priority_message}</p>
                </>
              ) : (
                <p>Loading governance card...</p>
              )}
            </article>

            <article className="panel">
              <h3>Inter-Agency Packet</h3>
              <ul className="report-list">
                {(interagencyPacket?.checklist ?? []).map((item, index) => (
                  <li key={`check-${index}`}>
                    <strong>Checklist {index + 1}</strong>
                    <p>{item}</p>
                  </li>
                ))}
              </ul>
              <div className="action-list">
                {(interagencyPacket?.tasks ?? []).slice(0, 5).map((task) => (
                  <div key={task.intervention_id} className="action-item">
                    <strong>{task.action_title}</strong>
                    <p>
                      Lead: {task.lead_agency} | Support:{' '}
                      {task.supporting_agencies.join(', ')}
                    </p>
                    <p>
                      Timeline {task.timeline_weeks} weeks | Cost{' '}
                      {task.estimated_cost_lakh.toFixed(2)} lakh
                    </p>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <section className="content-grid">
            <article className="panel">
              <h3>Five AI Components Status</h3>
              <div className="action-list">
                {aiComponents.map((component) => (
                  <div key={component.name} className="action-item">
                    <strong>{component.name}</strong>
                    <p>Technology: {component.technology}</p>
                    <p>Output: {component.policy_output}</p>
                    <p>
                      Status: {component.status} | API: <code>{component.endpoint}</code>
                    </p>
                  </div>
                ))}
              </div>
            </article>

            <article className="panel">
              <h3>Audit Trail (Transparency)</h3>
              <ul className="report-list">
                {auditTrail.map((event) => (
                  <li key={event.id}>
                    <strong>{event.action}</strong>
                    <p>
                      {event.actor_username} ({event.actor_role}) |{' '}
                      {new Date(event.timestamp).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            </article>
          </section>
        </>
      )}

      {error && <p className="status err">{error}</p>}
      {info && <p className="status ok">{info}</p>}
    </main>
  )
}

export default App
