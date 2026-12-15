import { taskTechnicalMetrics } from './recorded-technical-metrics.js';
import { taskUnitTechnicalMetrics } from './unit-technical-metrics.js';
import { taskUnitProgress } from './task-progress.js';
export { taskTechnicalMetrics, parseModelTechnicalLogs } from './recorded-technical-metrics.js';

/* Product preview only: keep unavailable telemetry separate from archived evidence.
 * Deterministic estimates keep a task/report consistent without claiming real use. */
export function taskOperationalMetrics(task = {}, {recordedOnly=false}={}) {
  const recorded = taskTechnicalMetrics(task);
  const units = task.units || [];
  const { total: expected, completed: executed } = taskUnitProgress(task);
  const metricTask=task.status==='done'&&!units.length&&!task.executionUnits?.length&&expected
    ?{...task,units:Array.from({length:expected},(_,index)=>({id:`unit-${index+1}`}))}:task;
  const rows=taskUnitTechnicalMetrics(metricTask,{recordedOnly});
  const summary=(key,sourceKey,rawTotal,precision)=>{
    const values=rows.filter(row=>row[key]!=null),simulated=values.some(row=>row[sourceKey]==='demo');
    const sum=values.length?Math.round(values.reduce((total,row)=>total+row[key],0)*precision)/precision:null;
    const completeUnitUsage=rows.length>0&&values.length===rows.length;
    const total=key==='durationSeconds'?rawTotal:rawTotal??(completeUnitUsage?sum:null);
    return {total,average:values.length?sum/values.length:null,min:values.length?Math.min(...values.map(row=>row[key])):null,max:values.length?Math.max(...values.map(row=>row[key])):null,
      totalDemo:total!=null&&simulated&&(rawTotal==null||Math.abs(total-rawTotal)>1/precision),rangeDemo:simulated};
  };
  const timing=summary('durationSeconds','durationSource',recorded.timing.totalSeconds,1000);
  const tokens=summary('totalTokens','tokenSource',recorded.tokens.total,1);
  return {
    execution: { executed, expected, value: expected ? executed / expected : 0 },
    timing: { totalSeconds:timing.total, unitAverageSeconds:timing.average,
      unitMinSeconds:timing.min, unitMaxSeconds:timing.max,totalDemo:timing.totalDemo,rangeDemo:timing.rangeDemo,
      note: recorded.timing.note || '任务总耗时使用任务起止记录；单元耗时独立计时。' },
    tokens: { total:tokens.total,unitAverage:tokens.average,unitMin:tokens.min,unitMax:tokens.max,totalDemo:tokens.totalDemo,rangeDemo:tokens.rangeDemo,
      note: tokens.totalDemo ? '缺少的 token用量 记录使用演示数据补全，合计与明细一致。' : recorded.tokens.note },
  };
}
