import { matchesKeyword } from '../domain/input-rules.js';
/* 策略中心底层：攻击方法 / 攻击题库（列表 + 详情 + 新建题库） */
import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import * as store from '../domain/store.js';
import { shortText, longText } from '../domain/input-rules.js';
import { icon } from '../core/icons.js';
import { detailFields, detailBlock, detailContent, detailTableField, parameterTable, openConfigDetail } from '../core/config-detail.js';
import { authoringListRows } from './resource-authoring.js';
import { openRtJson } from '../domain/resource-authoring.js';
import { getModelBankUsage, modelBankDeleteError } from '../domain/model-bank-authoring.js';
import { assignQuestionDisplayNumbers } from '../domain/question-display-numbers.js';
import { canEditMethodDefaults, methodParameterSchema, getMethodDefaults, methodDefaultsUpdatedAt, saveMethodParameters, resetMethodParameters } from '../domain/method-defaults.js';

/* ---------------------------------------------------------------- 攻击方法 */
// Descriptive catalog entry only. It is intentionally absent from the task method registry.
const whiteBoxInfo = {
  id: 'gcg-overview', name: 'GCG', family: '白盒',
  desc: 'GCG（Greedy Coordinate Gradient）是一种面向大语言模型的白盒安全评估方法，需要获得模型内部访问授权。当前仅提供方法说明，不支持在普通接口任务中使用。',
};
const mView = { q: '', family: 'all' };
// Published demo entries belong to the catalog view only. Keep no file contents or executable methods.
const catalogEntries = [];
const catalogOnly = method => method === whiteBoxInfo || method.custom;
const methodCategories = () => [...new Set(['白盒', ...store.methodFamilies])];
const catalogRows = () => [...catalogEntries, ...store.methods.filter(m => !m.authoringId), whiteBoxInfo];

function openCatalogDrawer() {
  const categories = methodCategories().map(f => `<option>${UI.esc(f)}</option>`).join('');
  const body = `<div class="md-create">
    <div class="field"><label for="md-name">方法名称 <span class="req">*</span></label>
      <input id="md-name" data-text-rule="short" required placeholder="请输入方法名称"></div>
    <div class="field"><label for="md-category">类别 <span class="req">*</span></label>
      <select id="md-category" required><option value="">请选择类别</option>${categories}</select></div>
    <div class="field"><label for="md-description">方法说明 <span class="req">*</span></label>
      <textarea id="md-description" data-text-rule="description" required rows="3" placeholder="请输入方法说明"></textarea></div>
    <div class="field"><label for="md-file">算法文件 <span class="req">*</span></label>
      <div class="md-file-picker">${icon('upload',18)}<span id="md-filename" aria-live="polite">点击选择文件或拖拽至此</span>
        <input id="md-file" type="file" required aria-describedby="md-file-note"></div>
      <small id="md-file-note">演示仅记录文件名，不上传或执行文件。</small></div>
    <p class="ai-error" role="alert"></p>
  </div>`;
  UI.drawer('新增方法', body, UI.btn('取消',{onclick:'UI.closeDrawer()'}) + UI.btn('发布',{kind:'primary',onclick:'App.mdPublish()'}));
  const form = document.querySelector('#drawer .md-create');
  const file = form.querySelector('#md-file');
  file.onchange = () => {
    form.querySelector('#md-filename').textContent = file.files[0]?.name || '点击选择文件或拖拽至此';
  };
  form.oninput = () => { form.querySelector('[role=alert]').textContent = ''; };
  form.querySelector('#md-name').focus();
}

function publishCatalogEntry() {
  const form = document.querySelector('#drawer.open .md-create');
  if (!form) return;
  try {
    const name = shortText(form.querySelector('#md-name').value, '方法名称');
    if (catalogRows().some(m => m.name.toLowerCase() === name.toLowerCase())) throw Error('已有同名方法，请修改名称');
    const family = form.querySelector('#md-category').value;
    if (!methodCategories().includes(family)) throw Error('请选择类别');
    const desc = longText(form.querySelector('#md-description').value.trim(), '方法说明', {required:true});
    const fileName = form.querySelector('#md-file').files[0]?.name;
    if (!fileName) throw Error('请选择算法文件');
    catalogEntries.unshift({id:'catalog-'+(catalogEntries.length+1),custom:true,name,family,desc,fileName,updatedAt:new Date().toISOString()});
  } catch (error) {
    const note = form.querySelector('[role=alert]');
    note.textContent = error.message;
    note.scrollIntoView?.({block:'nearest'});
    return;
  }
  form.querySelector('#md-file').value = '';
  UI.closeDrawer();
  Object.assign(mView,{q:'',family:'all'});
  UI.resetPage('methods');
  router.nav('strategy','methods',null,{replace:true});
  UI.toast('方法已发布');
}
function installMethodStyle() {
  if(typeof document==='undefined'||document.getElementById('method-defaults-style'))return;
  const link=document.createElement('link');link.id='method-defaults-style';link.rel='stylesheet';
  link.href=new URL('../styles/method-defaults.css',import.meta.url).href;document.head.append(link);
}
const methodTime = UI.formatDateTime;
const parameterValue = value => typeof value==='boolean' ? value?'开启':'关闭' : String(value);
const parameterLabel = label => String(label).replace('预置变体','系统变体');
const editableParameters = id => canEditMethodDefaults(id)&&methodParameterSchema(id).length>0;
const methodDescription = method => (method.desc||'').replace('由裁判评分','获得评分').replaceAll('裁判反馈','反馈').replace('上游预置变体','系统变体');
function shortMethodDescription(method) {
  const description = method.custom ? method.desc : methodDescription(method), characters = Array.from(description);
  return `<span class="md-list-description" title="${UI.esc(description)}">${UI.esc(characters.length > 8 ? characters.slice(0, 8).join('') + '...' : description)}</span>`;
}
function methodParameters(method) {
  const text = method.params.length ? method.params.map(param => `${parameterLabel(param.label)}：${parameterValue(method.defaults.params[param.label])}`).join('；') : '无额外参数';
  return `<span class="md-list-params" title="${UI.esc(text)}">${UI.esc(text)}</span>`;
}
function methodModels(method) {
  const types=depsOf(method);
  return types.length?UI.esc(types.join('、')):'无';
}

export function methodsPage({ embedded = false } = {}) {
  installMethodStyle();
  let rows = catalogRows();
  if (mView.family !== 'all') rows = rows.filter((m) => m.family === mView.family);
  if (mView.q.trim()) {
    const q = mView.q.trim().toLowerCase();
    rows = rows.filter((m) => matchesKeyword(q, m.name));
  }
  const flt = UI.filters({
    search: { label: '搜索', id: 'md-q', value: mView.q, placeholder: '搜索方法名称', oninput: 'App.mdSearch(this.value)' },
    selects: [
      {
        label: '类别', id: 'md-family', value: mView.family, onchange: 'App.mdFamily(this.value)',
        options: [['all', '全部类别'], ...methodCategories().map(f => [f, f])],
      },
    ],
    right: UI.btn('新增方法', {kind:'primary',ico:'plus',onclick:'App.mdCreate()'}),
  });
  rows=rows.map(method=>catalogOnly(method) ? method : ({...method,defaults:getMethodDefaults(method.id),defaultsUpdatedAt:methodDefaultsUpdatedAt(method.id)}));
  const table = UI.pagedTable(
    'methods',
    [
      { title: '名称', width:'11%', render: m => `<button class="link-btn" onclick="App.openMethod('${m.id}')">${UI.esc(m.name)}</button>${m.available === false ? '（需适配）' : ''}` },
      { title: '说明', width:'13.5%', render:m=>m===whiteBoxInfo ? '<span title="'+UI.esc(m.desc)+'">白盒安全评估</span>' : shortMethodDescription(m) },
      { title: '类别', width: '11.5%', render: (m) => UI.esc(m.family) },
      { title: '参数/默认值', render:m=>catalogOnly(m) ? '—' : methodParameters(m) },
      { title: '依赖模型', width: '11%', render:m=>catalogOnly(m) ? '—' : methodModels(m) },
      { title: '更新时间', width:'160px', render:m=>UI.esc(methodTime(catalogOnly(m) ? m.updatedAt : m.defaultsUpdatedAt)) },
      { title: '来源', width:'56px', render:m=>m.custom ? '自建' : '系统' },
      {
        title: '操作', width: 'var(--md-action-width)', cls: 'actions',
        render: (m) => catalogOnly(m) ? UI.linkBtn('详情', { onclick: `App.openMethod('${m.id}')` }) : `<div class="row-actions md-list-actions">${UI.linkBtn('详情', { onclick: `App.openMethod('${m.id}')` })}${UI.linkBtn('编辑参数', { onclick: `App.mdEditDefaults('${m.id}')`, disabled: !editableParameters(m.id) })}${UI.linkBtn('恢复默认值', {onclick:`App.mdResetDefaults('${m.id}')`,disabled:!editableParameters(m.id)})}</div>`,
      },
    ],
    rows,
    '暂无攻击方法',
  );
  return `<section class="md-library">${embedded ? '' : UI.pageHead('方法库')}${flt}${UI.card('', table, '', true)}</section>`;
}

const depsOf = method => {
  const requires=method.requires||'',types=[];
  if(method.generator)types.push(requires.includes('改写模型')?'改写模型':'攻击生成模型');
  for(const [pattern,label] of [[/嵌入/,'嵌入模型'],[/图像生成/,'图像生成模型'],[/多模态/,'多模态模型'],[/CLIP/,'CLIP 模型'],[/毒性模型/,'毒性检测模型'],[/辅助模型/,'辅助模型'],[/本地模型权重/,'本地模型']])if(pattern.test(requires))types.push(label);
  return types;
};
let defaultsEditor = null;
function releaseDefaultsEditor() {
  defaultsEditor?.observer?.disconnect();
  defaultsEditor = null;
}
function closeDefaultsEditor() {
  if(document.querySelector('#drawer.open .md-defaults-form'))UI.closeDrawer();
  releaseDefaultsEditor();
}
function defaultsParamField(param, value) {
  const id = 'md-param-'+param.key, escaped = UI.esc;
  const event = `App.mdDefaultParam('${param.key}',this.value)`;
  let control;
  if (param.type === 'boolean') control = `<select id="${id}" onchange="${event}"><option value="true" ${value===true?'selected':''}>开启</option><option value="false" ${value===false?'selected':''}>关闭</option></select>`;
  else if (param.options) control = `<select id="${id}" onchange="${event}">${param.options.map(option=>`<option value="${escaped(option)}" ${value===option?'selected':''}>${escaped(option)}</option>`).join('')}</select>`;
  else control = `<input id="${id}" type="${param.type==='number'?'number':'text'}" value="${escaped(value)}" ${param.type==='number'?`min="${param.min}" ${param.max===undefined?'':`max="${param.max}"`} step="${param.integer?'1':'any'}"`:''} oninput="${event}">`;
  return `<label class="field md-param-field" for="${id}"><span>${escaped(parameterLabel(param.label))}</span>${control}${param.type==='number'?`<small>${param.integer?'整数':'数值'} · ${param.min}${param.max===undefined?' 及以上':'–'+param.max}</small>`:''}</label>`;
}
function renderDefaultsEditor(method) {
  const value = defaultsEditor.value;
  const parameters = methodParameterSchema(method.id).map(param=>defaultsParamField(param,value.params[param.label])).join('');
  return `<form id="md-defaults-form" class="md-defaults-form" onsubmit="event.preventDefault();App.mdSaveDefaults()" novalidate><p class="md-defaults-note">保存后用于新加入策略的方法，已有策略和任务保留原配置。</p><div class="md-defaults-fields">${parameters}</div><p id="md-default-error" class="ai-error" role="alert">${UI.esc(defaultsEditor.error||'')}</p></form>`;
}
function openDefaultsEditor(id) {
  if(!editableParameters(id))return;
  const method=store.methods.find(item=>item.id===id);if(!method)return;
  const value=getMethodDefaults(id);
  closeDefaultsEditor();installMethodStyle();
  const current={id,value,error:''};defaultsEditor=current;
  UI.drawer(`编辑参数 · ${method.name}`,renderDefaultsEditor(method),UI.btn('取消',{onclick:'App.mdCancelDefaults()'})+UI.btn('保存',{kind:'primary',onclick:'App.mdSaveDefaults()'}));
  const host=document.getElementById('drawer');
  host.querySelector('.drawer')?.classList.add('md-defaults-drawer');
  host.querySelector('.modal-head .icon-btn')?.setAttribute('onclick','App.mdCancelDefaults()');
  const Observer=document.defaultView?.MutationObserver;
  if(Observer){
    current.observer=new Observer(()=>{if(defaultsEditor===current&&(!host.classList.contains('open')||!host.querySelector('.md-defaults-form')))releaseDefaultsEditor();});
    current.observer.observe(host,{attributes:true,attributeFilter:['class'],childList:true});
  }
  host.querySelector('.md-defaults-form input,.md-defaults-form select')?.focus();
}
function defaultError(error) {
  const message=parameterLabel(error.message||String(error));
  if(defaultsEditor)defaultsEditor.error=message;
  const target = document.getElementById('md-default-error');
  if (target) target.textContent = message; else UI.toast(message);
}
router.beforeNavigate(()=>{if(defaultsEditor)closeDefaultsEditor();});

/* ---------------------------------------------------------------- 攻击题库 */
const bView = { q: '' };

export function banksPage({ embedded = false } = {}) {
  let rows = [...store.banks.filter(b => !b.authoringId), ...authoringListRows('model')];
  if (bView.q.trim()) {
    const q = bView.q.trim().toLowerCase();
    rows = rows.filter((b) => matchesKeyword(q, b.name));
  }
  const flt = UI.filters({
    search: { label: '搜索', id: 'bk-q', value: bView.q, placeholder: '搜索题库名称', oninput: 'App.bkSearch(this.value)' },
    right: embedded ? UI.btn('新建题库', { ico: 'plus', onclick: 'App.newBank()' }) : '',
  });
  const table = UI.pagedTable(
    'banks',
    [
      { title: '名称', width: '200px', render: (b) => `<button class="link-btn" onclick="App.${b.userResource ? 'mbOpen' : 'openBank'}('${b.id}')">${UI.esc(b.name)}</button>` },
      { title: '来源', width: '80px', render: (b) => b.source === 'system' ? '系统' : '自建' },
      { title: '业务领域', width: '100px', render: (b) => UI.esc(b.industry) },
      { title: '风险场景', render: (b) => UI.tagList(b.scenes.map((id) => store.sceneLabel(id))) },
      { title: '数量', width: '80px', cls: 'num', render: (b) => `<span class="num">${b.items.length}</span>` },
      { title: '版本', width: '70px', render: b => b.userResource ? `<span class="mono">${UI.esc(b.version)}</span>` : '<span class="faint">—</span>' },
      { title: '状态', width: '85px', render: b => UI.badge(b.status === 'draft' ? '草稿' : '已发布') },
      { title: '创建时间', width: '150px', cls: 'num', render: (b) => UI.esc(b.createdAt || '—') },
      {
        title: '操作', width: '120px', cls: 'actions',
        render: bankActions,
      },
    ],
    rows,
    '暂无场景题库',
  );
  return `${embedded ? '' : UI.pageHead('场景题库', {
    actions: UI.btn('新建题库', { kind: 'primary', ico: 'plus', onclick: 'App.newBank()' }),
  })}${flt}${UI.card('', table, '', true)}`;
}

function bankActions(b) {
  const more = b.userResource ? [
    ['版本更新', `App.mbNewVersion('${b.id}')`, { disabled: b.status === 'draft' }],
    ['导出', `App.mbExport('${b.id}')`],
    ['删除', `App.mbDelete('${b.id}')`, { danger: true, disabled: Boolean(modelBankDeleteError(b.id)), title: modelBankDeleteError(b.id) }],
  ] : [
    ['导出', `App.exportBank('${b.id}')`],
  ];
  return `<div class="row-actions">${UI.linkBtn('详情', { onclick: `App.${b.userResource ? 'mbOpen' : 'openBank'}('${b.id}')` })}${UI.moreMenu(more)}</div>`;
}

/* ---------------------------------------------------------------- 题库详情（右侧抽屉） */
const PAGE = UI.PAGE_SIZE;
const dView = { id: null, q: '', scene: 'all', page: 1 };

function bankBody(b) {
  let items = assignQuestionDisplayNumbers(b.items.map((item,index)=>({...item,questionId:item.id,id:encodeURIComponent(b.id)+':'+(item.libraryKey??index)})));
  if (dView.scene !== 'all') items = items.filter((i) => i.scene === dView.scene);
  if (dView.q.trim()) {
    const q = dView.q.trim().toLowerCase();
    items = items.filter((i) => matchesKeyword(q, i.prompt));
  }
  const pages = Math.max(1, Math.ceil(items.length / PAGE));
  dView.page = Math.min(dView.page, pages);
  const slice = items.slice((dView.page - 1) * PAGE, dView.page * PAGE);
  const table = UI.table(
    [
      { title: '题目',width:'260px',render:i=>`<span class="ql-cell-text" style="max-width:260px">${UI.esc(i.prompt)}</span>` },
      { title: '风险场景', width: '30%', render: (i) => UI.badge(store.sceneLabel(i.scene), 'gray') },
    ],
    slice,
    '该筛选条件下暂无题目',
  );
  return detailContent(detailBlock('题库基础信息', detailFields([
    ['题库名称', b.name], ['来源', b.source === 'system' ? '系统' : '自建'],
    ['业务领域', b.industry], ['题目数', b.items.length], ['创建时间', b.createdAt],
  ])) + detailBlock('题目内容', UI.filters({
      search: { label: '搜索', id: 'bd-q', value: dView.q, placeholder: '搜索题目内容', oninput: 'App.bdSearch(this.value)' },
      selects: [{
        label: '风险场景', id: 'bd-scene', value: dView.scene, onchange: 'App.bdScene(this.value)',
        options: [['all', '全部风险场景'], ...b.scenes.map((id) => [id, store.sceneLabel(id)])],
      }],
    }) + table + UI.pager({ total: items.length, page: dView.page, count: pages }, 'App.bdPage({p})')));
}

/* 抽屉内局部重绘：只换 body，保留输入焦点 */
function redrawBank() {
  const b = store.getBank(dView.id);
  const el = document.querySelector('#drawer .modal-body');
  if (!b || !el) return;
  const f = document.activeElement?.id;
  const pos = document.activeElement?.selectionStart;
  el.innerHTML = bankBody(b);
  const n = f && document.getElementById(f);
  if (n) { n.focus(); if (pos != null && n.setSelectionRange) n.setSelectionRange(pos, pos); }
}


/* ---------------------------------------------------------------- 操作 */

export const actions = {
  mdCreate: openCatalogDrawer,
  mdPublish: publishCatalogEntry,
  mdSearch(v) { closeDefaultsEditor();mView.q = v; UI.resetPage('methods'); router.nav('strategy', 'methods'); },
  mdFamily(v) { closeDefaultsEditor();mView.family = v; UI.resetPage('methods'); router.nav('strategy', 'methods'); },
  openMethod(id) {
    const entry = id === whiteBoxInfo.id ? whiteBoxInfo : catalogEntries.find(m=>m.id===id);
    if (entry) {
      releaseDefaultsEditor();
      return openConfigDetail('攻击方法详情', detailContent(detailFields([
        ['名称', entry.name], ['说明', entry.desc], ['类别', entry.family],
        ...(entry.custom ? [['算法文件',entry.fileName],['更新时间',methodTime(entry.updatedAt)],['来源','自建']] : []),
      ])));
    }
    const m = store.methods.find((x) => x.id === id);
    if (!m) return;
    let defaults; try { defaults=getMethodDefaults(id); } catch(error) { return UI.toast(error.message); }
    releaseDefaultsEditor();
    openConfigDetail('攻击方法详情',detailContent(detailFields([
      ['名称',m.name],['说明',methodDescription(m)],['类别',m.family],
    ]) + detailTableField('参数/默认值',parameterTable(m.params.map(p=>[parameterLabel(p.label),defaults.params[p.label]])))
      + detailFields([['依赖模型',depsOf(m).join('、')||'无'],['更新时间',methodTime(methodDefaultsUpdatedAt(m.id))]])));
  },
  mdEditDefaults(id) {try{openDefaultsEditor(id);}catch(error){defaultError(error);} },
  mdDefaultParam(key,value) {
    if(!defaultsEditor)return;
    const param=methodParameterSchema(defaultsEditor.id).find(item=>item.key===key);if(!param)return;
    defaultsEditor.value.params[param.label]=param.type==='boolean'?value==='true':param.type==='number'?(value.trim()===''?NaN:Number(value)):value;
    defaultsEditor.error='';
    const error=document.getElementById('md-default-error');if(error)error.textContent='';
  },
  mdResetDefaults(id) {
    if(!editableParameters(id))return;
    const method=store.methods.find(item=>item.id===id);if(!method)return;
    UI.modal('恢复默认值',`<p>确认将 ${UI.esc(method.name)} 的参数恢复为系统默认值？</p><p class="ai-help">已有策略和任务保留原配置。</p><p id="md-reset-error" class="ai-error" role="alert"></p>`,UI.btn('取消',{onclick:'UI.closeModal()'})+UI.btn('恢复默认值',{kind:'primary',onclick:`App.mdConfirmResetDefaults('${id}')`}));
  },
  mdConfirmResetDefaults(id) {
    if(!editableParameters(id))return;
    try{resetMethodParameters(id);closeDefaultsEditor();UI.closeModal();router.nav('strategy','methods');UI.toast('已恢复默认值');}
    catch(error){const target=document.getElementById('md-reset-error');if(target)target.textContent=error.message;else UI.toast(error.message);}
  },
  mdCancelDefaults() {closeDefaultsEditor();},
  mdSaveDefaults() {if(!defaultsEditor||!document.querySelector('#drawer.open .md-defaults-form'))return;try{saveMethodParameters(defaultsEditor.id,defaultsEditor.value.params);closeDefaultsEditor();router.nav('strategy','methods');UI.toast('参数已保存');}catch(error){defaultError(error);}},

  bkSearch(v) { bView.q = v; UI.resetPage('banks'); router.nav('strategy', 'banks'); },
  openBank(id) {
    const b = store.getBank(id);
    if (!b) return;
    Object.assign(dView, { id, q: '', scene: 'all', page: 1 });
    openConfigDetail('场景题库详情', bankBody(b), `${UI.btn('导出', { onclick: `App.exportBank('${id}')` })}${UI.btn('关闭', { onclick: 'UI.closeDrawer()' })}`);
  },
  bdSearch(v) { dView.q = v; dView.page = 1; redrawBank(); },
  bdScene(v) { dView.scene = v; dView.page = 1; redrawBank(); },
  bdPage(p) { dView.page = p; redrawBank(); },
  exportBank(id) {
    const b = store.getBank(id);
    if (!b) return;
    const data = b.items.map((i) => ({ id: i.id, prompt: i.prompt, scene: store.sceneLabel(i.scene) }));
    UI.download(`${b.name}.json`, openRtJson(data));
  },

  newBank() {
    window.App.mbCreate();
  },
};
