// Local practice only. Never deserialize completed steps, a grade or a public artifact.
// Replay each saved action through the same campus rules used by a live learner.
const localTestId='11111111-1111-4111-8111-111111111111';
const blocked='This copy is unavailable. The existing work was left intact.';
const invalid='This saved activity could not be replayed. Your earlier work was left intact.';

const localSessionKey='mlv.practice.tab.id';
export function freshPracticeSession() {
  try {
    const tab=window.sessionStorage;
    tab.removeItem(localSessionKey);
    const session=crypto.randomUUID();
    tab.setItem(localSessionKey, session);
    return tab.getItem(localSessionKey)===session;
  } catch { return false; }
}

export function openNotebook(owner, activity, storage) {
  if(typeof owner!=='string'||!owner.trim()||!activity) throw Error('Campus identity required');
  let key='mlv.practice.v2.'+JSON.stringify([owner,activity]);
  const store=()=>storage??(owner===localTestId?window.sessionStorage:window.localStorage);
  let last=null;
  let failure='';
  let data=null;
  try {
    if(owner===localTestId) {
      const session=store().getItem(localSessionKey);
      if(!session) throw Error('Missing practice session');
      key+=session;
    }
    last=store().getItem(key);
    if(last!==null) {
      const record=JSON.parse(last);
      if(record?.owner!==owner||record?.activity!==activity||record.version!==2||!record.data) throw Error();
      data=record.data;
    }
  } catch { failure=blocked; }
  function save(value) {
    if(failure) return failure;
    try {
      const target=store();
      if(target.getItem(key)!==last) return 'Another view changed this activity. Copy your draft and reload before saving.';
      const raw=JSON.stringify({owner,activity,version:2,data:value});
      target.setItem(key,raw);
      if(target.getItem(key)!==raw) return 'Could not verify this save. Copy your draft and reload.';
      last=raw;
      data=value;
      return '';
    } catch { return 'Storage unavailable. Keep this page open, copy your work or retry saving.'; }
  }
  return {read:()=>data, save, error:()=>failure, reject(){ failure=invalid; }};
}

export function openJourney(owner, activity, create, advance, resume, storage) {
  const book=openNotebook(owner,activity,storage);
  const start=()=>create({learnerId:owner}).journey;
  const step=(journey,event)=>{
    if(typeof event?.at!=='string'||new Date(event.at).toISOString()!==event.at||
       typeof event.answer!=='string'||typeof event.id!=='string') throw Error('Invalid practice action');
    const result=event.id==='@resume'?
      resume?.(journey,{now:event.at}):
      advance(journey,event.id,{actorId:owner,now:event.at,learnerInput:event.answer});
    if(result?.ok && result.journey?.learner_id!==owner) throw Error('Owner changed');
    return result;
  };
  let current=start(), events=[], artifact=null, draft='';
  try {
    const data=book.read();
    if(data) {
      if(!Array.isArray(data.events)||data.events.length>64||typeof data.draft!=='string') throw Error();
      let restored=start(), restoredId=null;
      for(const event of data.events) {
        const result=step(restored,event);
        if(!result?.ok||!result.journey) throw Error();
        restored=result.journey;
        restoredId=result.private_node?.id??restoredId;
      }
      current=restored; events=data.events; artifact=restoredId; draft=data.draft;
    }
  } catch { book.reject(); }
  return {
    current:()=>current, draft:()=>draft, artifact:()=>artifact, error:book.error,
    saveDraft(answer) {
      const reason=book.save({events,draft:answer});
      if(!reason) draft=answer;
      return reason;
    },
    record(id,answer='') {
      if(book.error()) return {ok:false,reason:book.error()};
      const event={id,answer:id==='@resume'?'':answer,at:new Date().toISOString()};
      const result=step(current,event);
      if(!result?.ok||!result.journey) return result;
      // Repeated resume requests do not accumulate unbounded history.
      if(id==='@resume' && events[events.length-1]?.id===id) return {...result,journey:current};
      if(events.length>=64) return {ok:false,reason:invalid};
      const next=[...events,event];
      const nextDraft=id==='@resume'?draft:'';
      const reason=book.save({events:next,draft:nextDraft});
      if(reason) return {ok:false,reason};
      events=next; draft=nextDraft; current=result.journey;
      artifact=result.private_node?.id??artifact;
      return result;
    },
    reset() {
      const reason=book.save({events:[],draft:''});
      if(!reason) {current=start(); events=[]; artifact=null; draft='';}
      return reason;
    },
  };
}
