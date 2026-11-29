import {OPERATOR_MODE, FEED_URL, text, flightTitle, statusLabel, isActive, urgencyLabel, tone, stageLabel, normalizeFeed, sourceLimited, flightStale, health, visibleFlights, layout, mapLink, issueLink, destination, course, routeMotion} from './model.mjs';

const $ = id => document.getElementById(id);
const timeFormat = new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Berlin', dateStyle:'short', timeStyle:'medium'});
const clockFormat = new Intl.DateTimeFormat('en-GB', {timeZone:'UTC', hour:'2-digit', minute:'2-digit', second:'2-digit'});
const format = value => Number.isFinite(Date.parse(value)) ? `${timeFormat.format(new Date(value))} (Berlin)` : 'Not confirmed';
const element = (tag, value, className) => {const node = document.createElement(tag); if (value !== undefined) node.textContent = value; if (className) node.className = className; return node;};
let data = null, loading = false, failed = false, receivedAt = null, selectedId = null, previousFocus = null;
let motionPaused = matchMedia('(prefers-reduced-motion: reduce)').matches;

function shortId(flight) {return `${flight.repository.split('/').at(-1).replace(/^eventhacker[.-]/,'')} #${flight.number ?? '?'}`;}
function selectFlight(flight) {
  selectedId = flight.id;
  previousFocus = document.activeElement;
  renderDetail();
  if (!$('detail').open) $('detail').showModal();
  const url = new URL(location.href);
  url.searchParams.set('flight', flight.id);
  history.replaceState(null, '', url);
  markSelected();
}
function markSelected() {
  document.querySelectorAll('[data-flight]').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.flight === selectedId)));
}
function renderDetail() {
  if (!selectedId || !data) return;
  const flight = data.flights.find(item => item.id === selectedId);
  if (!flight) {
    $('detail-status').textContent = 'This task is no longer present in the current feed.';
    $('detail-status').dataset.tone = 'unknown';
    $('detail-map').hidden = true;
    $('detail-issue').hidden = true;
    $('detail-mission').textContent = '';
    $('detail-meta').replaceChildren();
    return;
  }
  const stale = flightStale(flight, data, failed);
  $('detail-id').textContent = flight.id;
  $('detail-title').textContent = flightTitle(flight);
  $('detail-status').textContent = `${stageLabel(flight)} · ${urgencyLabel(flight)}${flight.blocked ? ' · BLOCKED' : ''} · ${statusLabel(flight)}${stale ? ' · STALE / NOT CONFIRMED CURRENT' : ''}`;
  $('detail-status').dataset.tone = tone(flight);
  $('detail-mission').textContent = text(flight.mission?.en) || text(flight.mission) || '';
  $('detail-meta').replaceChildren();
  for (const [key,value] of [['Destination',destination(flight)?.name || 'Unconfirmed'],['Repository',flight.repository],['Issue state',flight.state],['Task created',format(flight.created_at)],['Task updated',format(flight.updated_at)],['Feed timestamp',format(data.checked_at)],['Labels',Array.isArray(flight.labels) ? flight.labels.filter(item => typeof item === 'string').join(' · ') || 'None' : 'Not confirmed']]) $('detail-meta').append(element('dt',key),element('dd',value));
  const map = mapLink(flight);
  $('detail-map').href = map;
  $('detail-map').textContent = map;
  $('detail-map').hidden = false;
  const issue = issueLink(flight);
  $('detail-issue').hidden = !issue;
  if (issue) {$('detail-issue').href = issue; $('detail-issue').textContent = issue;}
}
function render() {
  const status = health(data, failed);
  $('health').textContent = status.message;
  $('health').classList.toggle('warning', status.limited);
  $('checked').textContent = format(data?.checked_at);
  $('received').textContent = format(receivedAt);
  const active = data?.flights.filter(isActive);
  $('active').textContent = active ? String(active.length) : '—';
  $('urgent').textContent = active ? String(active.filter(flight => ['mayday','pan-pan'].includes(flight.urgency)).length) : '—';
  const flights = visibleFlights(data, $('search').value, $('include-closed').checked).filter(flight => !$('urgency-filter').value || flight.urgency === $('urgency-filter').value);
  $('targets').classList.toggle('dense', flights.length > 40);
  const positions = layout(data?.flights || []);
  $('visible-count').textContent = data ? `${flights.length} VISIBLE` : '—';
  $('targets').replaceChildren();
  $('flights').replaceChildren();
  for (const flight of flights) {
    const stale = flightStale(flight, data, failed);
    const marker = element('button', undefined, `target${stale ? ' stale' : ''}`);
    marker.type = 'button'; marker.dataset.tone = tone(flight); marker.dataset.flight = flight.id;
    marker.setAttribute('aria-label', `${flight.id}: ${flightTitle(flight)}. ${stageLabel(flight)} · ${urgencyLabel(flight)}${flight.blocked ? ' · blocked' : ''}${stale ? ' · stale' : ''}. Open details`);
    const target = destination(flight);
    marker.title = `${flight.id}: ${flightTitle(flight)} · ${target?.code || 'Destination unconfirmed'}`;
    const point = positions.get(flight.id); marker.style.left = `${point.x}%`; marker.style.top = `${point.y}%`; marker.dataset.side = point.x > 60 ? 'left' : 'right';
    const heading = course(point, target);
    marker.style.setProperty('--heading', `${heading ?? 0}deg`);
    marker.style.setProperty('--from-x', `${point.x}%`);
    marker.style.setProperty('--from-y', `${point.y}%`);
    marker.style.setProperty('--to-x', `${target ? point.x + (target.x - point.x) * .8 : point.x}%`);
    marker.style.setProperty('--to-y', `${target ? point.y + (target.y - point.y) * .8 : point.y}%`);
    marker.classList.toggle('enroute', routeMotion(flight, stale));
    marker.setAttribute('aria-label', `${marker.getAttribute('aria-label')}. Destination: ${target?.name || 'unconfirmed'}. Schematic route.`);
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('aria-hidden', 'true'); icon.classList.add('target-plane');
    const silhouette = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    silhouette.setAttribute('d', 'M12 2 14 4 14 9 22 14 22 17 14 14 14 19 17 21 17 23 12 21 7 23 7 21 10 19 10 14 2 17 2 14 10 9 10 4Z');
    icon.append(silhouette); marker.append(icon);
    marker.append(element('span',`${shortId(flight)} → ${target?.code || '?'}`),element('span',`${stageLabel(flight)} · ${urgencyLabel(flight)}${flight.blocked ? ' · BLOCKED' : ''}`,'target-state'));
    marker.addEventListener('click', () => selectFlight(flight)); $('targets').append(marker);
    const row = element('li'); const button = element('button'); button.type = 'button'; button.dataset.flight = flight.id; button.dataset.tone = tone(flight);
    const id = element('span',undefined,'flight-id'); id.append(element('span',shortId(flight)),element('span',urgencyLabel(flight)));
    button.append(id,element('span',flightTitle(flight),'flight-title'),element('span',`${stageLabel(flight)}${flight.blocked ? ' · BLOCKED' : ''} · ${statusLabel(flight)}${stale ? ' · STALE' : ''}`,'flight-state'));
    button.addEventListener('click', () => selectFlight(flight)); row.append(button); $('flights').append(row);
  }
  $('empty').hidden = flights.length > 0;
  $('empty').textContent = !data ? (failed ? 'No confirmed flight data. Please refresh.' : 'Loading flight data …') : flights.length ? '' : 'No matching tasks in this feed. Private and unconnected tasks may still exist.';
  $('coverage').textContent = data ? `${text(data.coverage)} · ${text(data.sync_mode) || 'Sync mode unknown'}${data.snapshot ? ' · Recovery-Snapshot' : ''}. ${OPERATOR_MODE ? 'Public and private magnetix-cgn repositories; chat-only tasks are not covered.' : 'Private sources and chat-only tasks are not covered.'}` : 'Coverage unconfirmed.';
  $('source-count').textContent = data ? `(${data.sources.length})` : '';
  $('sources').replaceChildren();
  for (const source of data?.sources || []) {
    const description = `${source.repository} · ${source.status} · ${source.complete === true ? 'complete' : 'Completeness unconfirmed'}${Number.isInteger(source.count) ? ` · ${source.count} Tasks` : ''} · ${format(source.updated_at)}${source.limited_to ? ` · ${text(source.limited_to) || 'limited coverage'}` : ''}`;
    $('sources').append(element('li',description,sourceLimited(source) ? 'warning' : ''));
  }
  markSelected(); renderDetail();
}
async function load() {
  if (loading) return;
  loading = true; $('refresh').disabled = true; $('refresh').textContent = 'Checking …';
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(FEED_URL, {credentials:'omit', cache:'no-store', redirect:'error', signal:controller.signal});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    data = normalizeFeed(await response.json(), OPERATOR_MODE);
    receivedAt = new Date().toISOString(); failed = false;
  } catch { failed = true; }
  finally {clearTimeout(timer); loading = false; $('refresh').disabled = false; $('refresh').textContent = 'Refresh now ↻'; render();}
  const requested = new URL(location.href).searchParams.get('flight');
  if (requested && !selectedId && data) {
    const flight = data.flights.find(item => item.id === requested);
    if (flight) selectFlight(flight);
  }
}
function setMotion() {
  document.querySelector('.scope').classList.toggle('paused',motionPaused);
  $('motion').setAttribute('aria-pressed',String(motionPaused));
  $('motion').textContent = motionPaused ? 'Resume motion' : 'Pause motion';
  $('motion').disabled = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if ($('motion').disabled) $('motion').textContent = 'Reduced motion';
}
$('motion').addEventListener('click',() => {motionPaused = !motionPaused;setMotion();});
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',event => {motionPaused = event.matches;setMotion();});
$('fullscreen').hidden = !document.fullscreenEnabled;
$('fullscreen').addEventListener('click',async () => {try {if (document.fullscreenElement) await document.exitFullscreen();else await document.documentElement.requestFullscreen();} catch {$('fullscreen').textContent = 'Fullscreen unavailable';}});
document.addEventListener('fullscreenchange',() => {$('fullscreen').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';});
$('refresh').addEventListener('click',load);
$('search').addEventListener('input',render);
$('include-closed').addEventListener('change',render);
$('urgency-filter').addEventListener('change',render);
$('close-detail').addEventListener('click',() => $('detail').close());
$('detail').addEventListener('close',() => {
  selectedId = null; const url = new URL(location.href);url.searchParams.delete('flight');history.replaceState(null,'',url);markSelected();
  const target = previousFocus?.dataset.flight ? [...document.querySelectorAll('[data-flight]')].find(node => node.dataset.flight === previousFocus.dataset.flight) : previousFocus;
  if (target?.isConnected) target.focus();else $('search').focus();
});
function tick() {$('clock').textContent = `${clockFormat.format(new Date())} UTC`;}
if (OPERATOR_MODE) {
  document.querySelector('.brand .eyebrow').textContent = 'EVENTHACKER / PROTECTED REPOSITORY SOURCES';
  $('overview-title').textContent = 'Operator sector';
  document.querySelector('.boundary').textContent = 'Public and private magnetix-cgn repositories. Local operator view only.';
}
tick(); setMotion(); render(); load();
setInterval(tick,1000);
setInterval(() => {render();load();},60000);
document.addEventListener('visibilitychange',() => {if (!document.hidden) {render();load();}});
