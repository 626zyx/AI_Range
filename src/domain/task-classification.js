/* Classification is captured when a task is created. Catalogs are injected: this module
 * never imports pages or the store, and historical evidence remains unchanged. */
import * as Tags from './resource-tags.js';
import { environmentTagSeed } from './environment-tags.js';
import { agentRiskAttributionRows } from './agent-risk-attribution.js';

const copy=value=>structuredClone(value);
const names=value=>[...new Set((Array.isArray(value)?value:String(value||'').split(/[,，、;；\n]/)).map(value=>String(value).trim()).filter(Boolean))];
export const modelResourceId=(bank,item,index)=>encodeURIComponent(bank.id)+':'+(item.libraryKey??index);

export function captureTaskClassification(config,{modelBanks=[],executionBanks=modelBanks,environmentQuestions=[],sourceUnits=[],sceneLabel=value=>value,capturedAt=new Date().toISOString(),allResources=false}={}){
  const kind=config.objectType==='agent'?'environment':'question';
  let resources=[];
  if(kind==='environment'){
    const selected=new Set(config.questionIds||config.taskIdSnapshot||sourceUnits.map(unit=>unit.sceneTaskId));
    resources=environmentQuestions.filter(row=>allResources||selected.has(row.id)||selected.has(row.taskId)).map(row=>({resourceId:row.id,taskId:row.taskId,title:row.title||row.goal,
      seeds:environmentTagSeed(row).seeds}));
  }else{
    const all=modelBanks.flatMap(bank=>(bank.items||[]).map((item,index)=>({resourceId:modelResourceId(bank,item,index),questionId:item.id,bankId:bank.id,libraryKey:item.libraryKey,prompt:item.prompt,
      seeds:{business:names(bank.business??bank.industry??''),risk:names(item.scenes??item.scene).map(label=>sceneLabel(label)||label)}})));
    const selected=[];
    // Keep creation-time execution identities as well as library identities. A
    // draft can change its selection without consulting later label metadata.
    for(const bank of executionBanks){
      const libraryBank=modelBanks.find(row=>row.id===bank.id||row.versions?.some(version=>version.catalogId===bank.id));
      const libraryRows=all.filter(row=>row.bankId===libraryBank?.id);
      (bank.items||[]).forEach((item,index)=>{
        const row=libraryRows.find(row=>item.libraryKey!=null&&row.libraryKey===item.libraryKey)||libraryRows.find(row=>row.questionId===item.id)||libraryRows.find(row=>row.prompt===item.prompt);
        if(row)(row.executions||=[]).push({bankId:bank.id,questionId:item.id,index});
      });
    }
    for(const ref of config.banks||[]){
      const executionBank=executionBanks.find(bank=>bank.id===ref.bankId);
      const libraryBank=modelBanks.find(bank=>bank.id===ref.bankId||bank.versions?.some(version=>version.catalogId===ref.bankId));
      const libraryRows=all.filter(row=>row.bankId===libraryBank?.id);
      const items=Array.isArray(ref.itemIds)?ref.itemIds.map(id=>executionBank?.items?.find(item=>item.id===id)).filter(Boolean):(executionBank?.items||[]).slice(0,ref.count??executionBank?.items?.length);
      for(const item of items){
        const row=libraryRows.find(row=>item.libraryKey!=null&&row.libraryKey===item.libraryKey)||libraryRows.find(row=>row.questionId===item.id)||libraryRows.find(row=>row.prompt===item.prompt);
        if(row)selected.push({...row,executionBankId:ref.bankId,executionQuestionId:item.id});
      }
    }
    // Legacy template configurations specify a count but no bank references. The
    // replay evidence identifies their prompts; the resulting new task receives
    // its own creation-time labels, never rewriting the source task.
    resources=allResources?all:selected.length?selected:all.filter(row=>sourceUnits.some(unit=>unit.target===row.prompt));
  }
  resources=[...new Map(resources.map(row=>[row.resourceId,row])).values()];
  Tags.registerResourceSeeds(kind,resources.map(row=>({id:row.resourceId,title:row.title||row.prompt,seeds:row.seeds})));
  const dimensions=Tags.listTagDimensions(),values=new Map(Tags.getResourcesTags(kind,resources.map(row=>row.resourceId)).map(row=>[row.id,row]));
  return {version:2,kind,capturedAt,dimensions,resources:resources.map(({seeds,...row})=>({...row,tags:Object.fromEntries(dimensions.map(dimension=>{
    const value=values.get(row.resourceId);return [dimension.id,value[dimension.id].map((id,index)=>({id,name:value.names[dimension.id][index]}))];
  }))}))};
}

/** Select labels only from the task's creation-time catalog. Resources added
 * later have no frozen association and intentionally remain unclassified. */
export function selectTaskClassification(config,catalog,{sourceUnits=[]}={}){
  if(!catalog)return null;
  let resources=[];
  if(catalog.kind==='environment'){
    const selected=new Set(config.questionIds||config.taskIdSnapshot||sourceUnits.map(unit=>unit.sceneTaskId));
    resources=catalog.resources.filter(row=>selected.has(row.resourceId)||selected.has(row.taskId));
  }else if(config.banks?.length){
    for(const ref of config.banks){
      const candidates=catalog.resources.flatMap(row=>(row.executions||[{bankId:row.executionBankId||row.bankId,questionId:row.executionQuestionId||row.questionId,index:0}])
        .filter(item=>item.bankId===ref.bankId).map(item=>({row,...item}))).sort((a,b)=>a.index-b.index);
      const chosen=Array.isArray(ref.itemIds)?candidates.filter(item=>ref.itemIds.includes(item.questionId)):candidates.slice(0,ref.count??candidates.length);
      resources.push(...chosen.map(({row,bankId,questionId})=>({...row,executionBankId:bankId,executionQuestionId:questionId})));
      for(const question of (config.modelQuestionSnapshots||[]).filter(row=>row.bankId===ref.bankId)){
        if(resources.some(row=>row.executionBankId===ref.bankId&&row.executionQuestionId===question.id))continue;
        const row=catalog.resources.find(row=>row.resourceId===question.classificationResourceId);
        if(row)resources.push({...row,executionBankId:ref.bankId,executionQuestionId:question.id});
      }
    }
  }else resources=catalog.resources.filter(row=>sourceUnits.some(unit=>unit.target===row.prompt));
  return {...copy(catalog),resources:copy([...new Map(resources.map(row=>[`${row.resourceId}:${row.executionBankId||''}:${row.executionQuestionId||''}`,row])).values()])};
}

/** Adapter shared by task pickers. Null means an unsaved task uses live tags. */
export function frozenClassificationProvider(snapshot){
  if(!snapshot)return {};
  return {
    getDimensions:()=>copy(snapshot.dimensions),
    getTags:dimension=>copy([...new Map(snapshot.resources.flatMap(row=>row.tags[dimension]||[]).map(tag=>[tag.id,tag])).values()]),
  };
}
export function frozenResourceClassification(snapshot,resourceId){
  if(!snapshot)return null;
  const resource=snapshot.resources.find(row=>row.resourceId===resourceId);
  const entries=snapshot.dimensions.map(dimension=>[dimension.id,resource?.tags[dimension.id]||[]]);
  return {id:resourceId,...Object.fromEntries(entries.map(([id,tags])=>[id,tags.map(tag=>tag.id)])),
    names:Object.fromEntries(entries.map(([id,tags])=>[id,tags.map(tag=>tag.name)]))};
}

export function attachTaskClassification(units,snapshot){
  if(!snapshot)return units;
  return units.map(unit=>{
    const exact=snapshot.resources.filter(row=>row.unitId&&(row.unitId===unit.id||row.unitId===unit.recordedUnitId));
    const candidates=exact.length?exact:snapshot.resources.filter(row=>snapshot.kind==='environment'?row.taskId===unit.sceneTaskId:
      unit.questionBankId&&unit.questionId?row.executionBankId===unit.questionBankId&&row.executionQuestionId===unit.questionId:row.prompt===unit.target);
    // A missing/ambiguous identity stays unclassified, rather than receiving an
    // unrelated resource's tags merely because its text happens to match.
    const resource=candidates.length===1?candidates[0]:null;
    return {...unit,classificationSnapshot:{resourceId:resource?.resourceId||null,dimensions:copy(snapshot.dimensions),tags:copy(resource?.tags||Object.fromEntries(snapshot.dimensions.map(row=>[row.id,[]])))}};
  });
}

export const classificationTags=(unit,dimension)=>unit.classificationSnapshot?.tags?.[dimension]??null;
export function classificationFields(unit){
  const snapshot=unit.classificationSnapshot;if(!snapshot)return [];
  return snapshot.dimensions.map(dimension=>({id:dimension.id,name:dimension.name,labels:(snapshot.tags[dimension.id]||[]).map(tag=>tag.name)}));
}

/** Reports share the same attribution denominator for saved and legacy tags. */
export const classifiedAgentRiskRows = agentRiskAttributionRows;
