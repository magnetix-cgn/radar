import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFeed, health, flightStale, sourceLimited, visibleFlights, urgencyLabel, tone, layout, mapLink, issueLink, STALE_MS, flightTitle, statusLabel, stageLabel, flightMotion} from '../model.mjs';

const now = Date.parse('2026-11-29T21:00:00Z');
const timestamp = new Date(now).toISOString();
const flight = (overrides = {}) => ({id:'owner/radar#1',repository:'owner/radar',number:1,title:'A task',url:'https://github.com/owner/radar/issues/1',stage:'taxi',status:'In progress',state:'open',urgency:'normal',updated_at:timestamp,...overrides});
const feed = (overrides = {}) => ({read_only:true,coverage:'Public repositories only',checked_at:timestamp,snapshot:false,sources:[{repository:'owner/radar',status:'fresh',complete:true,updated_at:timestamp}],flights:[flight()],...overrides});

test('rejects missing schema, protected coverage and malformed flights',() => {
  for (const invalid of [null,{},feed({read_only:false}),feed({coverage:'All repositories'}),feed({sources:[null]}),feed({flights:[flight({id:''})]})]) assert.throws(() => normalizeFeed(invalid));
});
test('deduplicates by actual ID retaining the newest task version',() => {
  const result = normalizeFeed(feed({flights:[flight({title:'old',updated_at:'2026-11-28T00:00:00Z'}),flight({title:'new'})]}));
  assert.equal(result.flights.length,1); assert.equal(result.flights[0].title,'new');
});
test('zero public urgencies never becomes global clearance',() => {
  const status = health(feed(),false,now);
  assert.equal(status.limited,false); assert.match(status.message,/Private and unconnected tasks are not covered/);
});
test('fails closed on unavailable data and preserves explicit failure state',() => {
  assert.equal(health(null,true,now).limited,true);
  assert.match(health(feed(),true,now).message,/failed/);
  assert.equal(flightStale(flight(),feed(),true,now),true);
});
test('snapshot, missing/future/old timestamps and per-source limitations are stale',() => {
  const cases = [feed({snapshot:true}),feed({checked_at:null}),feed({checked_at:new Date(now+120000).toISOString()}),feed({checked_at:new Date(now-STALE_MS-1).toISOString()}),feed({sources:[]}),feed({sources:[{repository:'owner/radar',status:'error'}]}),feed({flights:[flight({stale:true})]})];
  for (const data of cases) {assert.equal(health(data,false,now).limited,true);assert.equal(flightStale(data.flights[0],data,false,now),true);}
  assert.equal(sourceLimited({...feed().sources[0],complete:false},now),true);
  assert.equal(sourceLimited({...feed().sources[0],limited_to:'subset'},now),true);
  assert.equal(sourceLimited({...feed().sources[0],updated_at:'2026-11-28T00:00:00Z'},now),true);
});
test('source stage and urgency remain distinct, unknown urgency is explicit',() => {
  const warning = flight({stage:'gate',urgency:'pan-pan'});
  assert.equal(tone(warning),'pan-pan'); assert.equal(warning.stage,'gate');
  assert.equal(tone(flight({blocked:true})),'blocked');
  assert.equal(tone(flight({urgency:'unrecognized'})),'unknown');
  assert.match(urgencyLabel(flight({urgency:null})),/UNKNOWN/);
});
test('active selection excludes landed/history/closed, retains HOLD and ranks urgency',() => {
  const data = feed({flights:[flight({id:'normal'}),flight({id:'hold',stage:'holding',blocked:true}),flight({id:'urgent',urgency:'mayday'}),flight({id:'closed',state:'closed'}),flight({id:'landed',stage:'landed'}),flight({id:'history',stage:'history'})]});
  assert.deepEqual(visibleFlights(data).map(item => item.id),['urgent','hold','normal']);
  assert.equal(visibleFlights(data,'',true).length,6);
  assert.deepEqual(visibleFlights(data,'mayday').map(item => item.id),['urgent']);
});
test('layout is schematic, deterministic and places every unique task inside the radar',() => {
  const flights = Array.from({length:30},(_,index) => flight({id:`task#${index}`,stage:index%2 ? 'gate' : 'taxi'}));
  const result = layout(flights);
  assert.equal(result.size,flights.length); assert.deepEqual(layout([...flights].reverse()),result);
  for (const point of result.values()) assert.ok(Math.hypot(point.x-50,point.y-50) <= 44);
});
test('outward headings and distinct radii reflect ordered source stages, not task age', () => {
  const stages = ['gate','pushback','taxi','ready','airborne','landed'];
  const points = layout(stages.map(stage => flight({id:stage,stage})));
  let previous = 0;
  for (const stage of stages) {
    const point = points.get(stage), radius = Math.hypot(point.x-50,point.y-50);
    assert.ok(radius > previous); previous = radius;
    assert.ok(Math.abs(Math.sin(point.heading*Math.PI/180) - (point.x-50)/radius) < 1e-10);
    assert.ok(Math.abs(-Math.cos(point.heading*Math.PI/180) - (point.y-50)/radius) < 1e-10);
  }
});
test('a crowded backlog spreads into lanes and filtering preserves coordinates', () => {
  const flights = Array.from({length:25}, (_,i) => flight({id:`task#${i}`,stage:i === 0 ? 'holding' : 'gate'}));
  const points = layout(flights);
  const radii = [...points.values()].map(point => Math.hypot(point.x-50,point.y-50));
  assert.ok(Math.max(...radii)-Math.min(...radii) > 15);
  const selected = visibleFlights(feed({flights}),'task#1');
  for (const item of selected) assert.deepEqual(points.get(item.id),layout([...flights].reverse()).get(item.id));
  const values = [...points.values()];
  for (let i=0;i<values.length;i++) for (let j=i+1;j<values.length;j++) assert.ok(Math.hypot(values[i].x-values[j].x,values[i].y-values[j].y) > 6);
});
test('illustrative drift stops for stale, blocked, held, unknown and completed tasks', () => {
  for (const stage of ['gate','pushback','taxi','ready','airborne']) assert.equal(flightMotion(flight({stage}),false),true);
  for (const change of [{blocked:true},{state:'closed'},{stage:'holding'},{stage:'paused'},{stage:'landed'},{stage:'unknown'}]) assert.equal(flightMotion(flight(change),false),false);
  assert.equal(flightMotion(flight(),true),false);
});
test('click-through URLs encode task IDs and reject arbitrary or credential-bearing destinations',() => {
  assert.equal(new URL(mapLink(flight({id:'owner/radar#1&x=y'}))).searchParams.get('flight'),'owner/radar#1&x=y');
  assert.equal(issueLink(flight()),'https://github.com/owner/radar/issues/1');
  for (const url of ['javascript:alert(1)','https://example.invalid/','https://user:YOUR_SERVICE_SECRET@github.com/owner/radar/issues/1','http://github.com/owner/radar/issues/1','https://github.com/owner/radar/issues/2','https://github.com/owner/radar/issues/1?x=1']) assert.equal(issueLink(flight({url})),null);
});

test('protected repository feeds require explicit operator mode', () => {
  const protectedFeed = feed({coverage:'Authorized owned repositories'});
  assert.throws(() => normalizeFeed(protectedFeed));
  assert.equal(normalizeFeed(protectedFeed,true).flights.length,1);
  assert.throws(() => normalizeFeed(feed({coverage:'Unknown coverage'}),true));
});
test('PAN PAN remains visible ahead of normal flights including in HOLD', () => {
  const data = feed({flights:[flight({id:'normal'}),flight({id:'pan',urgency:'pan-pan',stage:'holding',blocked:true})]});
  assert.deepEqual(visibleFlights(data).map(f => f.id), ['pan','normal']);
  assert.deepEqual(visibleFlights(data,'PAN PAN').map(f => f.id), ['pan']);
});
test('English display preserves source classification and prefers supplied English titles', () => {
  const source = flight({title:'Source title',localized_title:{en:'English title'},status:'Geschlossen · Live-Release unbestätigt'});
  assert.equal(flightTitle(source),'English title');
  assert.equal(statusLabel(source),'Closed · live release unconfirmed');
  assert.equal(source.status,'Geschlossen · Live-Release unbestätigt');
  assert.equal(statusLabel(flight({status:'Unknown upstream text'})),'Unknown upstream text');
  assert.equal(urgencyLabel(flight({urgency:'__proto__'})),'URGENCY UNKNOWN');
  assert.match(stageLabel(flight({stage:'constructor'})),/Unknown stage/);
});
