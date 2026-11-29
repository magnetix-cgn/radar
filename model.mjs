export const OPERATOR_MODE = typeof location !== 'undefined' && location.hostname === '127.0.0.1';
export const FEED_URL = OPERATOR_MODE ? '/api/operator-flights' : 'https://map.eventhacker.de/api/flights';
export const STALE_MS = 15 * 60 * 1000;
export const STAGES = Object.freeze({gate:'Gate', pushback:'Pushback', taxi:'Taxi', holding:'HOLD / Delayed', ready:'Ready', airborne:'Airborne', landed:'Landed', scheduled:'Scheduled', cancelled:'Cancelled', diverted:'Diverted', paused:'Paused', unscheduled:'Unscheduled', history:'History'});
const CLOSED = new Set(['landed', 'cancelled', 'history']);
export const text = value => typeof value === 'string' ? value : '';
export const flightTitle = flight => text(flight.localized_title?.en) || text(flight.title);
const STATUS_TEXT = Object.freeze({
  'Backlog · keine Ausführung bestätigt':'Backlog · execution not confirmed',
  'Canceled · storniert / nicht geplant':'Cancelled · not planned',
  'Diversion · Ausweichroute laut GitHub':'Diversion · alternative route reported by GitHub',
  'Abgeschlossen · deployment-verified laut GitHub':'Closed · deployment-verified label on GitHub',
  'Geschlossen · nicht geplant':'Closed · not planned',
  'Geschlossen · Live-Release unbestätigt':'Closed · live release unconfirmed',
  'Blockiert laut GitHub':'Blocked according to GitHub',
  'Deployment läuft laut GitHub':'Deployment in progress according to GitHub',
  'Freigabe laut GitHub-Label':'Approved according to GitHub label',
  'Review / Tests laut GitHub':'Review / tests according to GitHub',
  'Bearbeitung laut GitHub':'In progress according to GitHub',
  'Worker-Auftrag vorbereitet · Start unbestätigt':'Worker request prepared · start unconfirmed',
});
export const statusLabel = flight => Object.hasOwn(STATUS_TEXT, flight.status) ? STATUS_TEXT[flight.status] : text(flight.status);
export const isActive = flight => flight.state === 'open' && !CLOSED.has(flight.stage);
const URGENCIES = Object.freeze({normal:'NORMAL', 'pan-pan':'PAN PAN', mayday:'MAYDAY', nordo:'NORDO'});
export const urgencyLabel = flight => Object.hasOwn(URGENCIES, flight.urgency) ? URGENCIES[flight.urgency] : 'URGENCY UNKNOWN';
export const tone = flight => ['mayday', 'pan-pan', 'nordo'].includes(flight.urgency) ? flight.urgency : flight.blocked ? 'blocked' : flight.urgency === 'normal' ? 'normal' : 'unknown';
export const stageLabel = flight => Object.hasOwn(STAGES, flight.stage) ? STAGES[flight.stage] : `Unknown stage (${text(flight.stage) || 'not supplied'})`;
export function oldTimestamp(value, now = Date.now()) {
  const parsed = Date.parse(value);
  return !Number.isFinite(parsed) || parsed > now + 60000 || now - parsed > STALE_MS;
}
export function normalizeFeed(data, operator = false) {
  if (!data || !Array.isArray(data.flights) || !Array.isArray(data.sources) || data.read_only !== true || !(data.coverage === 'Public repositories only' || (operator && data.coverage === 'Authorized owned repositories'))) throw new Error('Invalid public Map response');
  const unique = new Map();
  for (const flight of data.flights) {
    if (!flight || !text(flight.id) || !text(flight.repository) || !text(flight.title) || !['open','closed'].includes(flight.state)) throw new Error('Invalid flight record');
    const previous = unique.get(flight.id);
    if (!previous || (Date.parse(flight.updated_at) || 0) > (Date.parse(previous.updated_at) || 0)) unique.set(flight.id, flight);
  }
  for (const source of data.sources) {
    if (!source || !text(source.repository) || !text(source.status)) throw new Error('Invalid source record');
  }
  return {...data, flights:[...unique.values()]};
}
export function sourceLimited(source, now = Date.now()) {
  return !source || source.status !== 'fresh' || source.complete !== true || Boolean(source.limited_to) || oldTimestamp(source.updated_at, now);
}
export function flightStale(flight, data, failed = false, now = Date.now()) {
  return failed || data.snapshot === true || oldTimestamp(data.checked_at, now) || flight.stale === true || sourceLimited(data.sources.find(source => source.repository === flight.repository), now);
}
export function health(data, failed = false, now = Date.now()) {
  if (!data) return {limited:true, message:failed ? 'Fetch failed. No confirmed flight data.' : 'Checking data …'};
  const problems = [];
  if (failed) problems.push('Refresh failed; previous data is stale');
  if (data.snapshot === true) problems.push('Dated snapshot, not a live sync');
  if (oldTimestamp(data.checked_at, now)) problems.push('Source timestamp is stale or unconfirmed');
  if (!data.sources.length) problems.push('Source coverage unknown');
  const limited = data.sources.filter(source => sourceLimited(source, now)).length;
  if (limited) problems.push(`${limited} source(s) limited`);
  if (data.flights.some(flight => flightStale(flight, data, failed, now))) problems.push('Some task records are not confirmed current');
  return {limited:problems.length > 0, message:problems.length ? problems.join(' · ') : data.coverage === 'Authorized owned repositories' ? 'Public and private repository sources checked. Local operator view only.' : 'Public sources checked. Private and unconnected tasks are not covered.'};
}
export function visibleFlights(data, query = '', includeClosed = false) {
  if (!data) return [];
  const needle = query.trim().toLocaleLowerCase('en');
  const priority = {mayday:0,'pan-pan':1,nordo:2,blocked:3,unknown:4,normal:5};
  return data.flights.filter(flight => (includeClosed || isActive(flight)) && [flight.id,flight.title,flightTitle(flight),flight.status,statusLabel(flight),stageLabel(flight),urgencyLabel(flight)].some(value => text(value).toLocaleLowerCase('en').includes(needle)))
    .sort((a,b) => priority[tone(a)] - priority[tone(b)] || a.id.localeCompare(b.id));
}
export function layout(flights) {
  // Schematic stage rings, evenly spaced for legibility; no geographic data.
  const positions = new Map();
  for (const execution of [false, true]) {
    const group = flights.filter(flight => ['pushback','taxi','ready','airborne'].includes(flight.stage) === execution).sort((a,b) => a.id.localeCompare(b.id));
    group.forEach((flight,index) => {
      const angle = (index / group.length * 360 + (execution ? 20 : 8)) * Math.PI / 180;
      const radius = group.length > 40 ? (execution ? 10 : 28) + (index % 4) * 3 : execution ? 20 : 37;
      positions.set(flight.id,{x:50 + Math.sin(angle) * radius,y:50 - Math.cos(angle) * radius});
    });
  }
  return positions;
}
export function mapLink(flight) {
  const url = new URL('https://map.eventhacker.de/');
  url.searchParams.set('flight', flight.id);
  return url.href;
}
export function issueLink(flight) {
  try {
    const url = new URL(flight.url);
    const expected = `/${flight.repository}/issues/${flight.number}`;
    return url.protocol === 'https:' && url.hostname === 'github.com' && !url.username && !url.password && !url.port && url.pathname === expected && !url.search && !url.hash ? url.href : null;
  } catch { return null; }
}

export const DESTINATIONS = Object.freeze({
  EHW: Object.freeze({code:'EHW', name:'Eventhacker website', x:50, y:7}),
  PL: Object.freeze({code:'PL', name:'Picologic', x:87, y:72}),
  BW: Object.freeze({code:'BW', name:'Bollwerk website', x:13, y:72}),
});
const PROJECT_DESTINATIONS = Object.freeze({
  'magnetix-cgn/eventhacker-website':'EHW',
  'magnetix-cgn/picologic-website':'PL',
  'magnetix-cgn/bollwerk.website':'BW',
});
export function destination(flight) {
  const explicit = text(flight.destination_code).trim();
  const code = explicit || PROJECT_DESTINATIONS[flight.repository];
  return Object.hasOwn(DESTINATIONS, code) ? DESTINATIONS[code] : null;
}
export function course(from, to) {
  if (!to || (from.x === to.x && from.y === to.y)) return null;
  return (Math.atan2(to.x - from.x, from.y - to.y) * 180 / Math.PI + 360) % 360;
}
export function routeMotion(flight, stale) {
  return !stale && !flight.blocked && flight.state === 'open' && flight.stage === 'airborne' && Boolean(destination(flight));
}
