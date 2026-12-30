import {randomUUID} from 'node:crypto';
export const tools=[{id:'T01',name:'Cordless drill',category:'Power tools',units:2},{id:'T02',name:'Socket wrench set',category:'Hand tools',units:1},{id:'T03',name:'Sewing machine',category:'Textile repair',units:1},{id:'T04',name:'Bike repair stand',category:'Mobility repair',units:2},{id:'T05',name:'Digital multimeter',category:'Electronics',units:1}];
export const borrowers=['Workshop A','Workshop B','Workshop C','Workshop D'];
export const slots=['09:00–11:00','11:00–13:00','14:00–16:00','16:00–18:00'];
export class DomainError extends Error{constructor(message,status=400){super(message);this.status=status;}}
function check(ok,message,status=400){if(!ok)throw new DomainError(message,status);}
export function isoDay(ms=Date.now()){return new Date(ms).toISOString().slice(0,10);}
export function dates(now=Date.now()){return Array.from({length:7},(_,n)=>isoDay(now+n*86400000));}
const statuses=['confirmed','waitlisted','checked-out','returned','cancelled'];
const live=new Set(['confirmed','checked-out','returned']);
const match=(a,b)=>a.tool===b.tool&&a.day===b.day&&a.slot===b.slot;
const findTool=id=>tools.find(t=>t.id===id);
function validSlot(input,now){
 check(findTool(input.tool),'Choose a demo tool.');check(dates(now).includes(input.day),'Choose one of the next seven UTC dates.');check(Number.isInteger(input.slot)&&input.slot>=0&&input.slot<slots.length,'Choose a valid time slot.');
}
function audit(s,event,id,now,detail){s.history.push({id:randomUUID(),event,booking:id,at:new Date(now).toISOString(),detail}); if(s.history.length>500)s.history.shift();}
function capacity(s,key){return findTool(key.tool).units-s.maintenance.filter(m=>match(m,key)).reduce((n,m)=>n+m.units,0);}
function active(s,key){return s.bookings.filter(b=>match(b,key)&&live.has(b.status)).length;}
function promote(s,key,now){const promoted=[];for(const b of s.bookings.filter(b=>match(b,key)&&b.status==='waitlisted').sort((a,b)=>a.order-b.order)){if(active(s,key)>=capacity(s,key))break;if(s.bookings.some(x=>x.id!==b.id&&x.borrower===b.borrower&&x.day===b.day&&x.slot===b.slot&&live.has(x.status)))continue;b.status='confirmed';audit(s,'promoted',b.id,now,'Oldest eligible waitlist request promoted');promoted.push(b.id);}return promoted;}
export function initial(now=Date.now()){
 const day=dates(now)[0];const base={tool:'T02',day,slot:1};
 const s={bookings:[{...base,id:'RS-100',borrower:'Workshop A',status:'confirmed',order:1},{...base,id:'RS-101',borrower:'Workshop B',status:'waitlisted',order:2},{tool:'T03',day,slot:2,id:'RS-102',borrower:'Workshop C',status:'checked-out',order:3}],maintenance:[{id:'M-100',tool:'T04',day,slot:3,units:1}],history:[],requests:[],nextOrder:4};
 for(const b of s.bookings)audit(s,'sample',b.id,now,'Fictional workshop booking seeded as '+b.status);
 return s;
}
export function reserve(s,input={},now=Date.now()){
 validSlot(input,now);check(borrowers.includes(input.borrower),'Choose a fictional borrower.');check(typeof input.requestId==='string'&&/^[0-9a-f-]{36}$/i.test(input.requestId),'Valid request identifier required.');
 const request=s.requests.find(r=>r.id===input.requestId);
 const key={tool:input.tool,day:input.day,slot:input.slot,borrower:input.borrower};
 if(request){check(JSON.stringify(request.key)===JSON.stringify(key),'Request identifier already used.',409);return {booking:s.bookings.find(b=>b.id===request.booking),replayed:true};}
 check(s.bookings.length<200,'Demo booking limit reached; reset the workshop.',409);
 check(!s.bookings.some(b=>match(b,key)&&b.borrower===input.borrower&&!['returned','cancelled'].includes(b.status)),'This borrower already has an active request for this tool and time.',409);
 check(!s.bookings.some(b=>b.borrower===input.borrower&&b.day===input.day&&b.slot===input.slot&&live.has(b.status)),'This borrower already has a confirmed tool in this time slot.',409);
 const status=active(s,key)<capacity(s,key)?'confirmed':'waitlisted';
 const b={...key,id:randomUUID(),status,order:s.nextOrder++};s.bookings.push(b);s.requests.push({id:input.requestId,key,booking:b.id});audit(s,status,b.id,now,status==='confirmed'?'Capacity available':'Waiting for capacity in FIFO order');return {booking:b,replayed:false};
}
export function transition(s,id,input={},now=Date.now()){
 const b=s.bookings.find(b=>b.id===id);check(b,'Booking not found.',404);check(input.expectedStatus===b.status,'Booking status changed; refresh and retry.',409);
 check(dates(now).includes(b.day),'This sample booking is outside the active window.',409);
 const allowed={confirmed:['checked-out','cancelled'],waitlisted:['cancelled'],'checked-out':['returned']};
 check(allowed[b.status]?.includes(input.status),'Invalid booking transition.',409);
 b.status=input.status;audit(s,b.status,b.id,now,'Sample booking '+b.status);
 const promoted=b.status==='cancelled'?tools.flatMap(t=>promote(s,{tool:t.id,day:b.day,slot:b.slot},now)):[];
 // Return closes the borrowing workflow, but does not reallocate a reserved interval.
 return {booking:b,promoted};
}
export function addMaintenance(s,input={},now=Date.now()){
 validSlot(input,now);check(Number.isInteger(input.units)&&input.units>=1&&input.units<=findTool(input.tool).units,'Invalid maintenance quantity.');
 check(s.maintenance.length<100,'Maintenance limit reached.',409);check(capacity(s,input)-input.units>=active(s,input),'Cannot remove units from existing confirmed or checked-out reservations.',409);
 const m={id:randomUUID(),tool:input.tool,day:input.day,slot:input.slot,units:input.units};s.maintenance.push(m);audit(s,'maintenance-added',m.id,now,'Synthetic maintenance capacity block');return m;
}
export function removeMaintenance(s,id,now=Date.now()){const m=s.maintenance.find(m=>m.id===id);check(m,'Maintenance block not found.',404);check(dates(now).includes(m.day),'Block outside active window.',409);s.maintenance=s.maintenance.filter(x=>x.id!==id);audit(s,'maintenance-removed',id,now,'Capacity restored');return {promoted:promote(s,m,now)};}
export function view(s,day,now=Date.now()){
 check(dates(now).includes(day),'Choose a valid UTC date.');
 const matrix=tools.map(t=>({...t,slots:slots.map((label,slot)=>{const key={tool:t.id,day,slot};const available=capacity(s,key);const reserved=active(s,key);return {slot,label,available:available-reserved,capacity:available,reserved,maintenance:t.units-available,waitlisted:s.bookings.filter(b=>match(b,key)&&b.status==='waitlisted').length};})}));
 const bookings=s.bookings.filter(b=>b.day===day).sort((a,b)=>a.slot-b.slot||a.order-b.order);const counts=Object.fromEntries(statuses.map(x=>[x,bookings.filter(b=>b.status===x).length]));
 return {day,matrix,bookings,maintenance:s.maintenance.filter(m=>m.day===day),counts,history:s.history.slice(-30).reverse()};
}
