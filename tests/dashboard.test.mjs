import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deadlineStatus,dueRows,dueWindowMs,unitSpec} from '../lib/records-model.ts';
const now=Date.parse('2026-12-12T12:00:00+01:00');
const unit={id:'u',property_id:'p',dwelling_type:'flat',bedrooms:2};
const base={unit_id:'u',occupant_id:'o',status:'active',start_at:new Date(now-1e8).toISOString()};
const stay=(id,delta,more={})=>({...base,id,expires_at:new Date(now+delta).toISOString(),...more});
test('due list includes the exact Lagos deadline and seven-day boundary, oldest first',()=>{
 const records={units:[unit],properties:[{id:'p'}],occupants:[{id:'o'}],stays:[stay('edge',dueWindowMs),stay('end',0,{status:'ended'}),stay('tomorrow',86400000),stay('blocked',10,{status:'upcoming'}),stay('noon',0),stay('later',dueWindowMs+1),stay('old',-86400000),stay('orphan',0,{unit_id:'bad'}),stay('future-start',60,{start_at:new Date(now+20).toISOString()})]};
 assert.deepEqual(dueRows(records,now).map(row=>[row.stay.id,row.overdue,row.property.id,row.occupant.id]),[['old',true,'p','o'],['noon',true,'p','o'],['tomorrow',false,'p','o'],['edge',false,'p','o']]);
});
test('apartment type and bedroom labels are independent of rental type and optional',()=>{
 assert.equal(unitSpec(unit),'Flat · 2 bedrooms'); assert.equal(unitSpec({...unit,dwelling_type:null,bedrooms:0}),'Studio layout'); assert.equal(unitSpec({...unit,dwelling_type:null,bedrooms:null}),'');
});

test('deadline labels distinguish due now, remaining time, scheduled, and time expired',()=>{
 assert.deepEqual(deadlineStatus(now,now),{kind:'now',label:'Due now',relative:'Deadline reached'});
 assert.equal(deadlineStatus(now+2*86400000+3600000,now).relative,'In 2 days 1 hr');
 assert.equal(deadlineStatus(now+90*60000,now).relative,'In 1 hr 30 mins');
 assert.equal(deadlineStatus(now-10,now).relative,'less than 1 min overdue');
 assert.equal(deadlineStatus(now-86400000,now).relative,'1 day overdue');
 assert.equal(deadlineStatus(now+dueWindowMs+1,now).kind,'scheduled');
});
