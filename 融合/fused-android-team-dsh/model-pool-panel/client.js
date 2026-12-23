window.__ModuleLoader__.load({
  id: '@local/fused-android-model-pool-panel',
  factory(require) {
    const React = require('react'), h = React.createElement;
    const NS = 'android-model-pool';
    const zh = {
      evaluatorModels:'过程评估师 · 多模型评估', evaluatorHelp:'每选一个模型，就派出一个独立 Agent 同时评估同一份证据；全部结果交主控分析整合。受渠道请求并发上限约束。未选择时沿用默认单评估师。', evaluatorLegacy:'当前沿用旧单评估师配置；添加或移除评估模型后启用主控整合流程。', evaluatorAdd:'添加评估模型', evaluatorActual:'并行评估模型', evaluatorDefault:'使用默认单评估师',
      quota:'并发上限', quotaSave:'保存全局限额', quotaSaved:'DSH 全局并发上限已保存，后续请求立即生效。', quotaHelp:'按渠道标识和完整模型 ID 分别计数。此设置影响当前 DSH 实例内所有项目、会话及主控、子角色和评估师。留空表示不限；填 1–1000 的整数。达到上限后排队，模型响应结束后释放名额。其他 DSH 进程和外部软件不计入。', quotaPlaceholder:'不限', quotaInvalid:'并发上限须为 1–1000 的整数，留空表示不限。', quotaUnavailable:'并发运行时未加载，请完整退出并重开 DSH。', quotaDirty:'全局限额有未保存修改', quotaUsage:'上次读取：请求中 / 排队 / 停止待确认', quotaTitle:'DSH 全局模型并发限额', quotaIntro:'只在确有渠道并发限制时配置。影响当前 DSH 的所有项目和会话，不属于当前项目模型设置。', quotaSync:'刷新可限流模型', quotaOpen:'配置全局限额', quotaClose:'收起全局限额', title:'Android 团队模型配置', open:'配置', close:'收起', sync:'同步模型目录', syncing:'正在同步…', loading:'正在读取…', saving:'正在保存…', previewing:'正在计算实际选模…',
      intro:'通常只需选择团队默认模型；遇到不可用时再设一个备用。保存后用于后续任务，在途任务保持原模型。', project:'项目', revision:'配置版本',
      save:'保存并应用', saved:'已应用到后续任务，无需重启。当前会话已确认此配置，可继续初始化或派发。', retry:'重新读取', discard:'放弃修改', cancel:'取消',
      dirty:'有未保存修改', conflict:'配置或授权已变化，草稿已保留。请核对后重新读取。', reloadWarning:'重新读取将放弃未保存修改。', confirmReload:'放弃草稿并读取',
      error:'模型配置操作失败', readOnly:'当前连接无权执行配置命令。',
      default:'团队默认模型', automatic:'自动选择已授权模型', freshAutomatic:'跟随当前会话模型', primaryBackup:'备用模型（可选）',
      backup:'更多备用模型', backupHelp:'仅在首选模型不可用或启动前检查失败时，按顺序尝试。显式指定模型及固定对照不切换；已启动任务失败不自动重放。', addBackup:'添加备用模型', remove:'移除', up:'上移', down:'下移',
      fallback:'允许回退到当前已授权会话模型', fallbackHelp:'当前模型未登记时可作为最后备选；明确禁用或角色排除仍然有效。',
      advanced:'高级设置', advancedSummary:'角色例外、更多备用和评估师', roleSummary:'{overrides} 个角色使用专属模型 · {missing} 个角色暂无可用模型', evaluatorSummary:'过程评估：单模型', evaluatorMulti:'过程评估：{count} 个模型并行', moreBackups:'高级设置中还有 {count} 个备用模型',
      showAllRoles:'显示全部角色', showExceptions:'仅显示例外',
      scrollHelp:'鼠标移入列表后滚动查看；也可聚焦列表后使用方向键。', noRoles:'没有匹配的角色。', searchRoles:'搜索角色、职责或分组', models:'模型目录和路由状态', unselected:'尚未选用', enabled:'参与路由', disabled:'明确禁用', state:'路由状态', rank:'旧优先级', rankHelp:'仅兼容旧配置；不是质量评分。角色覆盖和项目默认优先。',
      authorized:'当前会话已授权', unauthorized:'当前会话未授权', empty:'本会话没有已授权模型。',
      other:'未授权及历史模型', authHelp:'使用其他模型：DSH 左侧“插件” → 内置插件配置 → 子智能体 → 模型选择，开启允许智能体为子智能体选择模型，勾选并保存所需模型，然后新建 Android 主控会话。已有会话不会追加授权。',
      directHelp:'可直接在默认、角色或备用下拉框中选择已授权模型，选中后自动加入“参与路由”。明确禁用的模型须先恢复用途。',
      parentOnly:'本会话尚未启用多模型授权，目前仅可使用当前会话模型。', policyModels:'本会话已按 DSH 授权清单开放模型。', current:'当前会话模型',
      missingCurrent:'尚未取得当前会话模型。请先在输入框下方选择模型，再点“重新读取”。', needsAuthorization:'需在 DSH 授权后新建会话', noRouteHelp:'请选一个已授权模型作为默认或备用；也可检查是否禁用、限制了角色范围或关闭了会话回退。',
      syncHelp:'同步只刷新候选目录，不会写入未选用模型或修改 DSH 授权。', syncNone:'目录没有返回模型，请检查 DSH 提供商配置。', syncPartial:'以下提供商目录读取失败：', synced:'目录已刷新',
      roles:'角色覆盖与实际选模', inherit:'继承项目默认', actual:'实际首选', actualHelp:'以下结果由派发所用的同一套规则计算，反映当前授权；不代表真实调用或质量评测。', noRoute:'无可用模型', backupActual:'后续备选', unavailable:'首选不可用，已采用备用',
      legacyScope:'旧角色范围', all:'全部角色', effort:'推理强度', effortDefault:'提供商默认', clear:'恢复为尚未选用',
      savedPreview:'已保存配置', draftPreview:'未保存草稿', noRestart:'修改模型配置无需重启 DSH。',
    };
    const en = {
      evaluatorModels:'Process evaluator · multiple models', evaluatorHelp:'One independent agent per selected model reviews the same evidence in parallel. The lead synthesizes all results. Provider request limits still apply. No selection uses the default single evaluator.', evaluatorLegacy:'This existing single-evaluator setting uses the legacy workflow. Add or remove an evaluator model to enable lead synthesis.', evaluatorAdd:'Add evaluator model', evaluatorActual:'Parallel evaluators', evaluatorDefault:'Use default single evaluator',
      quota:'Concurrency limit', quotaSave:'Save global limits', quotaSaved:'DSH-wide concurrency limits saved and active for future requests.', quotaHelp:'Count each exact provider and model ID separately. Applies to every project, session, lead, member and evaluator in this DSH instance. Empty means unlimited; enter 1–1000. Requests wait at the limit and release their slot when the model response ends. Other DSH processes and external apps are excluded.', quotaPlaceholder:'Unlimited', quotaInvalid:'Enter an integer 1–1000, or leave empty for unlimited.', quotaUnavailable:'Concurrency runtime is unavailable. Fully restart DSH.', quotaDirty:'Unsaved global limits', quotaUsage:'Last read: active / queued / stop unconfirmed', quotaTitle:'DSH-wide model concurrency limits', quotaIntro:'Configure only when a provider has a concurrency limit. These settings apply across every project and session in this DSH instance.', quotaSync:'Refresh model list', quotaOpen:'Configure global limits', quotaClose:'Collapse global limits', title:'Android team models',open:'Configure',close:'Collapse',sync:'Sync model catalog',syncing:'Syncing…',loading:'Loading…',saving:'Saving…',previewing:'Computing routes…',
      intro:'Usually, choose one team default. Add a backup if it becomes unavailable. Saved changes apply to future tasks; running tasks retain their models.',project:'Project',revision:'Revision',
      save:'Save and apply',saved:'Applied to future tasks without a restart. This session has confirmed the settings; initialize or dispatch to continue.',retry:'Reload',discard:'Discard draft',cancel:'Cancel',
      dirty:'Unsaved changes',conflict:'Settings or authorization changed. Your draft is retained; review and reload.',reloadWarning:'Reloading will discard the unsaved draft.',confirmReload:'Discard and reload',error:'Could not update models',readOnly:'This connection cannot run configuration commands.',
      default:'Team default model',automatic:'Choose an authorized model automatically',freshAutomatic:'Use the current session model',primaryBackup:'Backup model (optional)',backup:'Additional backups',backupHelp:'Tried in order only when the preferred model is unavailable or its preflight fails. Explicit task routes and fixed comparisons never switch. Started tasks are never replayed automatically.',addBackup:'Add backup',remove:'Remove',up:'Move up',down:'Move down',
      fallback:'Allow fallback to the authorized current session model',fallbackHelp:'An unregistered current model can be the final backup. Explicit disabling and role exclusions remain binding.',
      advanced:'Advanced settings', advancedSummary:'Role exceptions, more backups and evaluator', roleSummary:'{overrides} roles use a dedicated model · {missing} have no eligible model', evaluatorSummary:'Process evaluation: single model', evaluatorMulti:'Process evaluation: {count} models in parallel', moreBackups:'{count} more backups in advanced settings', showAllRoles:'Show all roles', showExceptions:'Show exceptions only',
      scrollHelp:'Scroll inside the list, or focus it and use the arrow keys.', noRoles:'No matching roles.', searchRoles:'Search roles, responsibilities or groups', models:'Model catalog and routing status',unselected:'Not selected',enabled:'Available for routing',disabled:'Explicitly disabled',state:'Routing status',rank:'Legacy priority',rankHelp:'Compatibility preference, not a quality score. Role overrides and project default take precedence.',authorized:'Authorized in this session',unauthorized:'Not authorized in this session',empty:'This session has no authorized models.',
      other:'Unauthorized and historical models',authHelp:'For other models, open DSH Plugins → Built-in plugin configuration → Subagents → Model selection, enable selection, choose and save the allowed models, then create an Android lead session. Existing sessions do not gain new authorization.',syncHelp:'Sync refreshes candidates only. It never saves unselected models or changes DSH authorization.',syncNone:'The catalog returned no models. Check DSH provider settings.',syncPartial:'Catalog providers unavailable:',synced:'Catalog refreshed',
      directHelp:'Choose an authorized model directly as the default, a role override or a backup to enable it for routing. Explicitly disabled models must first be re-enabled.',parentOnly:'Multi-model selection is not enabled for this session. Only its current model is available.',policyModels:'This session uses the model allowlist authorized by DSH.',current:'Current session model',missingCurrent:'The current session model is not available yet. Choose a model below the composer, then reload.',needsAuthorization:'Authorize in DSH, then create a new session',noRouteHelp:'Choose an authorized default or backup, or check disabled models, role restrictions and session fallback.',
      roles:'Role overrides and effective models',inherit:'Use project default',actual:'Effective first choice',actualHelp:'Calculated using the same routing rules as dispatch and current authorization. This is not a live model call or a quality benchmark.',noRoute:'No eligible model',backupActual:'Next candidates',unavailable:'Preferred route unavailable; using backup',legacyScope:'Legacy role scope',all:'All roles',effort:'Reasoning effort',effortDefault:'Provider default',clear:'Return to unselected',savedPreview:'Saved settings',draftPreview:'Unsaved draft',noRestart:'Model changes do not require restarting DSH.',
    };
    const same=(a,b)=>a.provider===b.provider&&a.model===b.model;
    const clone=value=>JSON.parse(JSON.stringify(value));
    function draftOf(view){return clone(view.routing);}
    function rowsOf(view,draft,catalog,limits){
      if(!view||!draft)return [];
      const rows=clone(draft.routes);
      for(const model of [...view.authorized,...(view.current?[view.current]:[]),...(catalog?.models??[]),...(limits??[])])if(!rows.some(row=>same(row,model)))rows.push({...model,status:'unselected'});
      return rows;
    }
    function changeModel(draft,model,status){
      const next=clone(draft),old=next.routes.find(row=>same(row,model));
      if(status==='unselected'){
        next.routes=next.routes.filter(row=>!same(row,model));
        if(old){if(next.defaultRouteId===old.id)delete next.defaultRouteId;next.backupRouteIds=(next.backupRouteIds??[]).filter(id=>id!==old.id);if(next.evaluatorRouteIds)next.evaluatorRouteIds=next.evaluatorRouteIds.filter(id=>id!==old.id);next.roleRoutes=Object.fromEntries(Object.entries(next.roleRoutes??{}).filter(([,id])=>id!==old.id));}
      }else if(old)old.status=status;
      else{let id=`project-model-${next.routes.length+1}`;while(next.routes.some(row=>row.id===id))id+='-new';next.routes.push({id,provider:model.provider,model:model.model,status,roles:['*'],qualityRank:0});}
      return next;
    }
    // Slot wrappers use display:contents: this card is a direct flex item in
    // DSH's composer stack. Like the built-in dock cards it must not shrink.
    const css=`
.amp{box-sizing:border-box;flex:none;min-width:0;width:calc(100% - 2 * var(--dsh-composer-side-clearance,0px) - 2 * var(--dsh-composer-dock-inset,0px));max-width:calc(var(--dsh-composer-card-max-width,100%) - 2 * var(--dsh-composer-dock-inset,0px));font:inherit;color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);margin:4px auto;overflow:hidden}
.amp summary{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:9px 12px;cursor:pointer;font-size:12px;line-height:18px}.amp summary strong{font-weight:600}.amp-end{margin-left:auto;color:var(--dsw-alias-label-secondary)}
.amp-body{max-height:min(60vh,var(--dsh-composer-text-max-height,336px));overflow:auto;padding:0 12px 12px;display:flex;flex-direction:column;gap:12px}.amp p{margin:0}.amp-small{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}.amp-path{overflow-wrap:anywhere;font-size:11px}.amp-toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.amp button,.amp select,.amp input[type=number],.amp input[type=search]{font:inherit;font-size:12px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);max-width:100%}.amp button{cursor:pointer}.amp button:disabled,.amp select:disabled{opacity:.55;cursor:not-allowed}.amp :is(button,input,select,summary,[tabindex]):focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}.amp .amp-primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base)}
.amp-scroll{box-sizing:border-box;flex:none;min-height:0;min-width:0;height:240px;max-height:40vh;overflow-y:auto;overscroll-behavior-y:contain;scrollbar-gutter:stable;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;padding:8px;display:flex;flex-direction:column;gap:8px}.amp-scroll>*{flex:none}.amp-advanced{border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}.amp-advanced>summary{padding:4px 0;font-weight:600}.amp-advanced-body{display:flex;flex-direction:column;gap:10px;padding-top:8px}
.amp-row{padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;display:flex;flex-direction:column;gap:7px}.amp-name{font-size:12px;overflow-wrap:anywhere;font-weight:600}.amp label{display:flex;align-items:center;gap:8px;font-size:12px}.amp-title{font-size:12px;font-weight:600}.amp-notice{padding:9px;border-left:3px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:1.6;overflow-wrap:anywhere}.amp-error{border-color:var(--dsw-alias-state-error-primary)}.amp-success{border-color:var(--dsw-alias-state-success-primary)}.amp-role{display:grid;grid-template-columns:minmax(130px,1fr) minmax(140px,2fr);gap:6px;font-size:12px;border-bottom:1px solid var(--dsw-alias-border-l1);padding:8px 0}.amp-role .amp-small{grid-column:1/-1}.amp input[type=number]{width:65px}.amp-footer{padding:10px 12px;border-top:1px solid var(--dsw-alias-border-l1)}@media(max-width:520px){.amp-role{grid-template-columns:1fr}.amp-body{max-height:min(50vh,var(--dsh-composer-text-max-height,336px))}}
`;
    return {inject:['slots','locale','remote','remote.commands'],apply(ctx){
      ctx.effect(()=>ctx.locale.register(NS,{en,zh}),'Android model dictionaries');const t=ctx.locale.bind(NS);
      async function call(sessionId,verb,payload){
        const reply=await ctx.remote.commands.execute(sessionId,`/android-model-pool ${verb}${payload===undefined?'':' '+JSON.stringify(payload)}`,[]);
        if(!reply.ok)throw Object.assign(new Error(reply.error.message),{code:reply.error.code});
        const result=reply.value?.result;if(!result)throw new Error(t('error'));
        let value;try{value=JSON.parse(result.text);}catch{throw new Error(result.text||t('error'));}
        if(result.kind!=='success')throw Object.assign(new Error(value.message||t('error')),{code:value.code});return value;
      }
      function Panel(props){
        React.useSyncExternalStore(ctx.locale.subscribe.bind(ctx.locale),ctx.locale.getSnapshot.bind(ctx.locale));
        const isChild=props.useSession(state=>state.subagent!==null),preset=props.useProjection('agentPreset'),modelSelection=props.useProjection('modelSelection'),canWrite=props.useAccess('commands.execute');
        const modelKey=JSON.stringify(modelSelection??null);
        const [mode,setMode]=React.useState(null),[open,setOpen]=React.useState(false),[quotaOpen,setQuotaOpen]=React.useState(false),[view,setView]=React.useState(null),[draft,setDraft]=React.useState(null),[initial,setInitial]=React.useState('');
        const [busy,setBusy]=React.useState(''),[error,setError]=React.useState(''),[saved,setSaved]=React.useState(false),[quotaError,setQuotaError]=React.useState(''),[catalog,setCatalog]=React.useState(null),[quotaCatalog,setQuotaCatalog]=React.useState(null),[synced,setSynced]=React.useState(false),[quotaSynced,setQuotaSynced]=React.useState(false),[reloadArmed,setReloadArmed]=React.useState(false),[quotaReloadArmed,setQuotaReloadArmed]=React.useState(false);
        const [roleFilter,setRoleFilter]=React.useState(''),[showAllRoles,setShowAllRoles]=React.useState(false);
        const [quotaView,setQuotaView]=React.useState(null),[quotaDraft,setQuotaDraft]=React.useState([]),[quotaSaved,setQuotaSaved]=React.useState(false);
        const quotaDirty=!!quotaView&&JSON.stringify(quotaDraft)!==JSON.stringify(quotaView.limits);
        const quotaInvalid=quotaDraft.some(row=>!Number.isSafeInteger(row.limit)||row.limit<1||row.limit>1000);
        const [preview,setPreview]=React.useState(null),[previewBusy,setPreviewBusy]=React.useState(false),[previewError,setPreviewError]=React.useState('');
        const generation=React.useRef(0),pending=React.useRef(false);
        const visible= !isChild&&preset==='fused-android-lead-v0001'&&mode?.sessionId===props.sessionId&&mode?.preset===preset&&mode.visible;
        React.useEffect(()=>{
          let active=true,timer,delay=1000;setMode(null);generation.current++;pending.current=false;setBusy('');
          if(isChild||preset!=='fused-android-lead-v0001'||!props.sessionId)return()=>{active=false;};
          async function check(){let retry=false;try{const result=await call(props.sessionId,'mode');if(active){setMode({...result,sessionId:props.sessionId,preset});retry=result.retryable===true;}}catch{retry=true;}finally{if(active&&retry){timer=setTimeout(check,delay);delay=Math.min(delay*2,30000);}}}
          void check();return()=>{active=false;clearTimeout(timer);generation.current++;pending.current=false;};
        },[props.sessionId,preset,isChild]);
        const routingDirty=!!draft&&JSON.stringify(draft)!==initial;
        React.useEffect(()=>{
          if(!visible||!view||!draft)return;
          let active=true;setPreview(null);setPreviewError('');setPreviewBusy(true);
          const timer=setTimeout(async()=>{try{const result=await call(props.sessionId,'preview',draft);if(active)setPreview(result.preview);}catch(e){if(active)setPreviewError(e.message);}finally{if(active)setPreviewBusy(false);}},200);
          return()=>{active=false;clearTimeout(timer);};
        },[visible,props.sessionId,draft,view?.token,modelKey]);
        React.useEffect(()=>{if(visible&&view)void action('read',true,true);},[visible,modelKey]);
        const edit=next=>{setDraft(next);setSaved(false);setError('');};
        async function action(verb,force=false,preserveDraft=false,openProject=true,discardQuotaDraft=false){
          if(pending.current||!canWrite)return;
          if(verb==='read'&&openProject&&routingDirty&&!force){setReloadArmed(true);return;}
          if(verb==='read'&&!openProject&&quotaDirty&&!force){setQuotaReloadArmed(true);return;}
          pending.current=true;const key=++generation.current;setBusy(verb==='save'||verb==='concurrency-save'?'saving':verb==='sync'?'syncing':'loading');if(openProject)setError('');else setQuotaError('');setSaved(false);setQuotaSaved(false);setReloadArmed(false);setQuotaReloadArmed(false);if(openProject)setOpen(true);
          try{
            const result=await call(props.sessionId,verb,verb==='save'?{routing:draft,expectedToken:view.token}:verb==='concurrency-save'?{limits:quotaDraft,expectedToken:quotaView.token}:undefined);
            if(key!==generation.current)return;
            if(verb==='concurrency-save'){setQuotaView(result.concurrency);setQuotaDraft(clone(result.concurrency.limits));setQuotaSaved(true);return;}
            if(openProject&&(verb==='sync'||preserveDraft)&&routingDirty&&JSON.stringify(result.routing)!==JSON.stringify(view.routing)){setError(t('conflict'));return;}
            if(openProject){
              const next=(verb==='sync'||preserveDraft)&&routingDirty?draft:draftOf(result);
              if(!(quotaDirty&&(verb==='save'||verb==='sync'||preserveDraft))){setQuotaView(result.concurrency??null);setQuotaDraft(clone(result.concurrency?.limits??[]));}
              setView(result);setDraft(next);setInitial(JSON.stringify(draftOf(result)));
              if(verb==='sync'){setCatalog(result.catalog);setSynced(true);}else setSynced(false);
              if(verb==='save')setSaved(true);
            }else{
              if(!view){setView(result);setDraft(draftOf(result));setInitial(JSON.stringify(draftOf(result)));}
              if(!quotaDirty||discardQuotaDraft){setQuotaView(result.concurrency??null);setQuotaDraft(clone(result.concurrency?.limits??[]));}
              if(verb==='sync'){setQuotaCatalog(result.catalog);setQuotaSynced(true);}
            }
          }catch(e){if(key===generation.current){const message=/CAS|STALE|CONFLICT/.test(e.code||'')?t('conflict'):e.message;if(openProject)setError(message);else setQuotaError(message);}}
          finally{if(key===generation.current){pending.current=false;setBusy('');}}
        }
        const openProjectPanel=()=>{setOpen(true);if(!view&&!pending.current)void action('read');};
        const openQuotaPanel=()=>{setQuotaOpen(true);if(!quotaView&&!pending.current)void action('read',false,true,false);};
        if(!visible)return null;
        const rows=rowsOf(view,draft,catalog),quotaRows=rowsOf(view,draft,quotaCatalog,quotaDraft),authorized=row=>view.authorized.some(model=>same(model,row));
        const selected=draft?.routes.filter(row=>row.status==='enabled')??[];
        const label=row=>`${row.provider} / ${row.model}`;
        const overrides=draft?Object.keys(draft.roleRoutes??{}).filter(id=>id!=='evaluator').length:0;
        const missingRoles=new Set((preview??[]).filter(row=>!row.selected).map(row=>row.roleId));
        const filteredRoles=view?.roles.filter(role=>{
          const matches=(role.title+' '+role.id+' '+role.group+' '+role.description).toLowerCase().includes(roleFilter.toLowerCase());
          return matches&&(showAllRoles||draft.roleRoutes?.[role.id]||missingRoles.has(role.id)||role.id==='evaluator');
        })??[];
        const format=(key,values)=>Object.entries(values).reduce((text,[name,value])=>text.replace(`{${name}}`,String(value)),t(key));
        const optionId=row=>row.id??JSON.stringify([row.provider,row.model]);
        const choices=rows.filter(row=>authorized(row)||row.id);
        const eligible=(row,role)=>authorized(row)&&row.status!=='disabled'&&(!role||!row.roles?.length||row.roles.includes('*')||row.roles.includes(role));
        function choose(value,update,role){
          const row=choices.find(row=>optionId(row)===value);
          if(value&&(!row||!eligible(row,role)))return;
          const next=row?.status==='unselected'?changeModel(draft,row,'enabled'):clone(draft);
          update(next,row?next.routes.find(item=>same(item,row)).id:'');edit(next);
        }
        function options(role){return choices.map(row=>h('option',{key:optionId(row),value:optionId(row),disabled:!eligible(row,role)},label(row)+(!authorized(row)?` (${t('unauthorized')})`:row.status==='disabled'?` (${t('disabled')})`:'')));}
        function routeSelect(value,onChange,placeholder,role,ariaLabel){return h('select',{value:value??'',disabled:!!busy||!canWrite,onChange:e=>choose(e.target.value,onChange,role),'aria-label':ariaLabel??(role?`${t('roles')}: ${role}`:t('default'))},h('option',{value:''},placeholder),...options(role));}
        function evaluatorModels(){
          const ids=draft.evaluatorRouteIds?.length?draft.evaluatorRouteIds:draft.roleRoutes?.evaluator?[draft.roleRoutes.evaluator]:[];
          const setIds=(next,values)=>{next.evaluatorRouteIds=values;next.roleRoutes={...(next.roleRoutes??{})};delete next.roleRoutes.evaluator;};
          return h('div',{className:'amp-evaluators'},h('p',{className:'amp-small'},t('evaluatorHelp')),draft.roleRoutes?.evaluator&&!draft.evaluatorRouteIds?.length&&h('p',{className:'amp-small'},t('evaluatorLegacy')),
            ...ids.map(id=>{const item=draft.routes.find(row=>row.id===id);return h('div',{className:'amp-toolbar',key:id},h('span',{className:'amp-small'},item?label(item):id),h('button',{type:'button',disabled:!!busy||!canWrite,'aria-label':`${t('remove')}: ${item?label(item):id}`,onClick:()=>{const next=clone(draft);setIds(next,ids.filter(value=>value!==id));edit(next);}},t('remove')));}),
            h('select',{value:'',disabled:!!busy||!canWrite,'aria-label':t('evaluatorAdd'),onChange:e=>e.target.value&&choose(e.target.value,(next,id)=>setIds(next,[...ids,id]),'evaluator')},h('option',{value:''},t('evaluatorAdd')),...choices.filter(row=>eligible(row,'evaluator')&&!ids.includes(row.id)).map(row=>h('option',{key:optionId(row),value:optionId(row)},label(row)))),
            ids.length===0&&h('p',{className:'amp-small'},t('evaluatorDefault')));
        }
        function modelRow(row){
          const allowed=authorized(row),known=draft.routes.some(item=>same(item,row));
          return h('div',{className:'amp-row',key:JSON.stringify([row.provider,row.model])},h('div',{className:'amp-name'},label(row)),
            !allowed&&!known?h('p',{className:'amp-small'},t('needsAuthorization')):h('label',null,t('state'),h('select',{value:row.status,disabled:!!busy||!canWrite,'aria-label':`${t('state')}: ${label(row)}`,onChange:e=>edit(changeModel(draft,row,e.target.value))},h('option',{value:'unselected'},t('unselected')),h('option',{value:'enabled',disabled:!allowed},t('enabled')),h('option',{value:'disabled',disabled:!allowed&&row.status!=='enabled'&&row.status!=='disabled'},t('disabled')))),
            h('div',{className:'amp-small'},t(allowed?'authorized':'unauthorized')),
            known&&row.status==='enabled'&&h('details',null,h('summary',null,t('legacyScope')),h('p',{className:'amp-small'},row.roles?.length?row.roles.join(', '):t('all')),h('p',{className:'amp-small'},t('rankHelp')),
              h('label',null,t('rank'),h('input',{type:'number',value:row.qualityRank??0,disabled:!!busy||!canWrite||!allowed,onChange:e=>edit({...draft,routes:draft.routes.map(item=>item.id===row.id?{...item,qualityRank:e.target.value===''?'':Number(e.target.value)}:item)})})),
              row.roles&&!row.roles.includes('*')&&h('button',{type:'button',disabled:!!busy||!canWrite||!allowed,onClick:()=>edit({...draft,routes:draft.routes.map(item=>item.id===row.id?{...item,roles:['*']}:item)})},t('all'))),
            known&&row.reasoningEfforts?.length>0&&h('label',null,t('effort'),h('select',{value:row.defaultReasoningEffort??'',disabled:!!busy||!canWrite||!allowed,onChange:e=>{const next=clone(draft),item=next.routes.find(r=>r.id===row.id);if(e.target.value)item.defaultReasoningEffort=e.target.value;else item.defaultReasoningEffort=null;edit(next);}},h('option',{value:''},t('effortDefault')),...row.reasoningEfforts.map(value=>h('option',{value,key:value},value)))));
        }
        function quotaModelRow(row){
          const usage=quotaView?.usage?.filter(item=>same(item,row))??[];
          return h('div',{className:'amp-row',key:JSON.stringify([row.provider,row.model])},h('div',{className:'amp-name'},label(row)),h('div',{className:'amp-small'},t(authorized(row)?'authorized':'unauthorized')),
            h('label',null,t('quota'),h('input',{type:'number',min:1,max:1000,step:1,placeholder:t('quotaPlaceholder'),value:quotaDraft.find(item=>same(item,row))?.limit??'',disabled:!!busy||!canWrite,'aria-label':`${t('quota')}: ${label(row)}`,onChange:e=>{const limits=quotaDraft.filter(item=>!same(item,row));if(e.target.value!=='')limits.push({provider:row.provider,model:row.model,limit:Number(e.target.value)});limits.sort((a,b)=>JSON.stringify([a.provider,a.model]).localeCompare(JSON.stringify([b.provider,b.model])));setQuotaDraft(limits);setQuotaSaved(false);setError('');}})),
            usage.length>0&&h('p',{className:'amp-small'},t('quotaUsage')+': '+usage.map(item=>`${item.active} / ${item.waiting} / ${item.uncertain}`).join(' · ')));
        }
        function primaryBackup(){
          const ids=draft.backupRouteIds??[];
          return routeSelect(ids[0]??'',(next,id)=>{const tail=ids.slice(1).filter(value=>value!==id);next.backupRouteIds=id?[id,...tail]:tail;},t('automatic'),undefined,t('primaryBackup'));
        }
        const projectDetails=h('details',{className:'amp',open,onToggle:e=>{if(e.target!==e.currentTarget)return;if(e.currentTarget.open)openProjectPanel();else setOpen(false);}},h('style',null,css),
          h('summary',null,h('strong',null,t('title')),h('span',{className:'amp-end'},t(open?'close':'open'))),
          open&&h('div',{className:'amp-body','aria-busy':!!busy},h('p',{className:'amp-small'},t('intro')),view&&h('p',{className:'amp-path'},`${t('project')}: ${view.workspace} · ${t('revision')}: ${view.revision}`),
            busy&&h('p',{role:'status'},t(busy)),error&&h('div',{role:'alert',className:'amp-notice amp-error'},error),saved&&h('div',{role:'status',className:'amp-notice amp-success'},t('saved')),
            !canWrite&&h('p',{className:'amp-notice'},t('readOnly')),
            draft&&h(React.Fragment,null,
              h('label',null,t('default'),routeSelect(draft.defaultRouteId,(next,id)=>{if(id)next.defaultRouteId=id;else delete next.defaultRouteId;},t(selected.length?'automatic':'freshAutomatic'))),
              h('label',null,t('primaryBackup'),primaryBackup()),
              previewBusy&&h('p',{role:'status',className:'amp-small'},t('previewing')),previewError&&h('p',{role:'alert',className:'amp-notice amp-error'},previewError),
              preview&&h('p',{className:'amp-small'},t('actual')+': '+(preview.find(row=>row.roleId!=='evaluator')?.selected?label(preview.find(row=>row.roleId!=='evaluator').selected):t('noRoute'))+' · '+format('roleSummary',{overrides,missing:missingRoles.size})),
              h('details',{className:'amp-advanced'},h('summary',null,t('advanced')+' · '+t('advancedSummary')),
                h('div',{className:'amp-advanced-body'},
                  h('div',{className:'amp-toolbar'},h('div',{className:'amp-title'},t('backup')),h('p',{className:'amp-small'},t('backupHelp'))),
                  ...(draft.backupRouteIds??[]).slice(1).map((id,index)=>h('div',{className:'amp-toolbar',key:id},h('span',{className:'amp-small'},`${index+2}. ${label(draft.routes.find(row=>row.id===id))}`),...[[-1,'up'],[1,'down'],[0,'remove']].map(([offset,key])=>h('button',{type:'button',key,disabled:!!busy||!canWrite||offset!==0&&(index+offset<0||index+offset>=draft.backupRouteIds.length-1),onClick:()=>{const ids=[...draft.backupRouteIds],position=index+1;if(offset===0)ids.splice(position,1);else [ids[position],ids[position+offset]]=[ids[position+offset],ids[position]];edit({...draft,backupRouteIds:ids});}},t(key))))),
                  h('select',{value:'',disabled:!!busy||!canWrite||(draft.backupRouteIds?.length??0)>=10,'aria-label':t('addBackup'),onChange:e=>e.target.value&&choose(e.target.value,(next,id)=>{next.backupRouteIds=[...(next.backupRouteIds??[]),id];})},h('option',{value:''},t('addBackup')),...choices.filter(row=>eligible(row)&&!(draft.backupRouteIds??[]).includes(row.id)).map(row=>h('option',{key:optionId(row),value:optionId(row)},label(row)))),
                  h('label',null,h('input',{type:'checkbox',checked:draft.allowCurrentSessionFallback,disabled:!!busy||!canWrite,onChange:e=>edit({...draft,allowCurrentSessionFallback:e.target.checked})}),t('fallback')),h('p',{className:'amp-small'},t('fallbackHelp')),
                  h('div',{className:'amp-title'},t('roles')),h('p',{className:'amp-small'},t('actualHelp')),h('p',{className:'amp-small'},t(routingDirty?'draftPreview':'savedPreview')),
                  h('div',{className:'amp-toolbar'},h('input',{type:'search',value:roleFilter,placeholder:t('searchRoles'),'aria-label':t('searchRoles'),onChange:e=>setRoleFilter(e.target.value)}),h('button',{type:'button',onClick:()=>setShowAllRoles(!showAllRoles)},t(showAllRoles?'showExceptions':'showAllRoles'))),
                  h('div',{className:'amp-scroll',role:'region','aria-label':t('roles'),tabIndex:0},filteredRoles.length===0&&h('p',{className:'amp-small'},t('noRoles')),...filteredRoles.map(role=>{const row=preview?.find(item=>item.roleId===role.id);return h('div',{className:'amp-role',key:role.id},h('span',{title:role.id+' · '+role.description},role.id==='evaluator'?t('evaluatorModels'):role.title||role.id),role.id==='evaluator'?evaluatorModels():routeSelect(draft.roleRoutes?.[role.id],(next,id)=>{const roleOverrides={...(next.roleRoutes??{})};if(id)roleOverrides[role.id]=id;else delete roleOverrides[role.id];next.roleRoutes=roleOverrides;},t('inherit'),role.id),h('p',{className:'amp-small'},role.description),row?.mode==='parallel'?h('p',{className:'amp-small'},t('evaluatorActual')+': '+row.members.map(item=>item.selected?label(item.selected):`${item.routeId} (${t('noRoute')})`).join(' · ')):row&&h('p',{className:'amp-small'},t('actual')+': '+(row.selected?label(row.selected):t('noRoute')),row.reason==='preferred-unavailable'?' · '+t('unavailable'):'',row.backups.length?' · '+t('backupActual')+': '+row.backups.map(label).join(' → '):''),row&&!row.selected&&h('p',{className:'amp-small'},t(view.authorized.length?'noRouteHelp':view.authorizationSource==='missing-current-model'?'missingCurrent':'authHelp')));})),
                  h('div',{className:'amp-title'},t('models')),h('p',{className:'amp-small'},t(view.authorizationSource==='parent-model'?'parentOnly':view.authorizationSource==='missing-current-model'?'missingCurrent':'policyModels')),
                  synced&&h('p',{role:'status',className:'amp-small'},`${t('synced')}: ${catalog?.models.length??0} · ${t('syncHelp')}`),catalog?.failedProviders?.length>0&&h('p',{className:'amp-notice'},t('syncPartial')+' '+catalog.failedProviders.join(', ')),catalog?.models.length===0&&h('p',{className:'amp-small'},t('syncNone')),
                  h('div',{className:'amp-toolbar'},h('button',{type:'button',disabled:!!busy||!canWrite,onClick:()=>action('sync',false,true)},t('sync')),h('button',{type:'button',disabled:!!busy||!canWrite,onClick:()=>action('read',true,true)},t('retry'))),
                  h('p',{className:'amp-small'},t('directHelp')),h('p',{className:'amp-small'},t('scrollHelp')),
                  h('div',{className:'amp-scroll',role:'region','aria-label':t('models'),tabIndex:0},rows.filter(authorized).length===0&&h('p',{className:'amp-notice'},t('empty')),...rows.filter(authorized).map(modelRow)),
                  rows.some(row=>!authorized(row))&&h('details',null,h('summary',null,`${t('other')} (${rows.filter(row=>!authorized(row)).length})`),h('p',{className:'amp-small'},t('authHelp')),...rows.filter(row=>!authorized(row)).map(modelRow)),h('p',{className:'amp-small'},t('authHelp')))),
              reloadArmed&&h('div',{className:'amp-notice'},t('reloadWarning'),h('div',{className:'amp-toolbar'},h('button',{onClick:()=>action('read',true)},t('confirmReload')),h('button',{onClick:()=>setReloadArmed(false)},t('cancel'))))),
            open&&h('div',{className:'amp-toolbar amp-footer'},h('button',{type:'button',className:'amp-primary',disabled:!!busy||!canWrite||!draft||previewBusy||!!previewError||!preview,onClick:()=>action('save')},t('save')),routingDirty&&h('span',{className:'amp-small'},t('dirty')))));
        const quotaDetails=h('details',{className:'amp amp-global',open:quotaOpen,onToggle:e=>{if(e.target!==e.currentTarget)return;if(e.currentTarget.open){openQuotaPanel();return;}setQuotaOpen(false);}},
          h('summary',null,h('strong',null,t('quotaTitle')),h('span',{className:'amp-end'},t(quotaOpen?'quotaClose':'quotaOpen'))),
          quotaOpen&&h('div',{className:'amp-body','aria-busy':!!busy},h('p',{className:'amp-small'},t('quotaIntro')),busy&&h('p',{role:'status'},t(busy)),quotaError&&h('div',{role:'alert',className:'amp-notice amp-error'},quotaError),quotaSaved&&h('div',{role:'status',className:'amp-notice amp-success'},t('quotaSaved')),
            !quotaView&&h('p',{className:'amp-notice'},t('quotaUnavailable')),
            quotaView&&h(React.Fragment,null,h('p',{className:'amp-small'},t('quotaHelp')),!quotaSynced&&h('p',{className:'amp-small'},t('syncHelp')),
              h('div',{className:'amp-toolbar'},h('button',{type:'button',disabled:!!busy||!canWrite,onClick:()=>action('sync',false,true,false)},t('quotaSync')),h('button',{type:'button',disabled:!!busy||!canWrite,onClick:()=>action('read',false,true,false)},t('retry'))),
              quotaReloadArmed&&h('div',{className:'amp-notice'},t('reloadWarning'),h('div',{className:'amp-toolbar'},h('button',{type:'button',onClick:()=>action('read',true,true,false,true)},t('confirmReload')),h('button',{type:'button',onClick:()=>setQuotaReloadArmed(false)},t('cancel')))),
              h('div',{className:'amp-scroll',role:'region','aria-label':t('quotaTitle'),tabIndex:0},quotaRows.filter(row=>authorized(row)||quotaDraft.some(limit=>same(limit,row))).length===0&&h('p',{className:'amp-small'},t('empty')),...quotaRows.filter(row=>authorized(row)||quotaDraft.some(limit=>same(limit,row))).map(quotaModelRow)),
              quotaRows.some(row=>!authorized(row))&&h('details',null,h('summary',null,`${t('other')} (${quotaRows.filter(row=>!authorized(row)).length})`),...quotaRows.filter(row=>!authorized(row)).map(quotaModelRow))),
            h('div',{className:'amp-toolbar amp-footer'},h('button',{type:'button',className:'amp-primary',disabled:!!busy||!canWrite||!quotaView||!quotaDirty||quotaInvalid,onClick:()=>action('concurrency-save',false,false,false)},t('quotaSave')),quotaDirty&&h('span',{className:'amp-small'},t('quotaDirty')),quotaInvalid&&h('span',{role:'alert',className:'amp-small'},t('quotaInvalid')))));
        return h(React.Fragment,null,projectDetails,quotaDetails);
      }
      ctx.slots.inject('conversation.input.dock',()=>ctx.slots.register({name:'conversation.input.dock',id:'android-model-pool',order:30,locale:NS},props=>h(Panel,{...props,key:props.sessionId})));
    }};
  },
});
