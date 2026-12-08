/*
 * Browser half of Advisor Mode.
 *
 * Contributes one collapsible, inline row to the composer's existing model
 * menu. React is supplied by the host module loader; no Harness Client package
 * is imported and no DOM outside this slot is created or modified.
 */
window.__ModuleLoader__.load({
  id: '@rayfinn/dsh-advisor-mode',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    let createPortal = null
    try {
      const reactDom = require('react-dom')
      if (reactDom && typeof reactDom.createPortal === 'function') createPortal = reactDom.createPortal
    } catch { /* render in the registered overlay when react-dom is unavailable */ }

    function createStore(initial = null) {
      let value = initial
      const listeners = new Set()
      return {
        get: () => value,
        set(next) { value = next; for (const listener of [...listeners]) listener() },
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
      }
    }

    function useStore(store) {
      const [value, setValue] = React.useState(store.get)
      React.useEffect(() => store.subscribe(() => { setValue(store.get()) }), [store])
      return value
    }

    const NS = 'advisor-mode'
    const ROUTE = 'api/advisor-mode'
    const EMPTY_CATALOG = { groups: [], status: 'idle' }

    const en = {
      'row.label': 'Advisor',
      'row.none': 'None',
      'row.select': 'Select',
      'row.loading': 'Loading…',
      'row.error': 'Needs attention',
      'panel.title': 'Choose an advisor',
      'panel.hint': 'A stronger model is recommended.',
      'field.model': 'Advisor model',
      'field.effort': 'Advisor reasoning',
      'field.context': 'Context window',
      'field.mode': 'Intervention',
      'field.reviewEvery': 'Review every (steps)',
      'model.none': 'None',
      'model.unavailable': 'not in the current catalog',
      'menu.search': 'Search models…',
      'menu.noResults': 'No matching models',
      'effort.default': 'Default',
      'effort.defaultNamed': 'Default ({name})',
      'context.follows': 'Based on model configuration',
      'home.notice': 'Home selections become the default for new sessions.',
      'mode.onDemand': 'On demand',
      'mode.proactive': 'Proactive review',
      'mode.hybrid': 'Manual + periodic + final',
      'action.save': 'Save',
      'action.saveDefault': 'Save as default for new sessions',
      'action.reset': 'Restore defaults',
      'action.close': 'Close',
      'action.retryCatalog': 'Retry model catalog',
      'busy.select': 'Saving advisor settings…',
      'busy.reset': 'Restoring defaults…',
      'busy.default': 'Saving defaults…',
      'notice.select': 'Advisor settings updated.',
      'notice.reset': 'Defaults restored for this session.',
      'notice.default': 'Saved as the default for new sessions.',
      'state.unsaved': 'Unsaved changes',
      'status.error': 'Advisor review failed.',
      'status.incomplete': 'Advisor review is incomplete.',
      'status.success': 'Automatic advisor review completed.',
      'status.noConcerns': 'Automatic advisor review found no concerns.',
      'status.running': 'Automatic advisor review is running.',
      'status.cancelled': 'Advisor review was cancelled.',
      'limits.title': 'Effective review limits',
      'limits.summary': 'Snapshot {snapshot} chars · message {message} chars · attempt {attempt} s · total {total} s',
      'catalog.loading': 'Loading the current model catalog…',
      'catalog.empty': 'No advisor models are available in the current catalog.',
      'catalog.providerFailure': '{name}: {message}',
      'error.generic': 'The advisor request failed.',
      'error.transport': 'The request did not reach Harness. Check this window’s connection and try again.',
      'error.http': 'Harness returned an HTTP error.',
      'error.malformed': 'Harness returned an invalid advisor response.',
      'error.catalog': 'The current model catalog could not be loaded.',
      'error.steps': 'Enter a whole number from 1 through 1000.',
      'error.configuration': 'Advisor configuration error: {message}',
      'tool.title': 'Consult advisor',
      'tool.inProgress': 'In progress',
      'tool.error': 'Failed',
      'tool.stopped': 'Stopped',
      'tool.incomplete': 'Incomplete',
      'tool.reviewId': 'Review',
      'tool.attempt': 'Attempt',
      'tool.phase': 'Phase',
      'tool.elapsed': 'Elapsed',
      'tool.verdict': 'Verdict',
      'tool.diagnostics': 'Diagnostics',
      'tool.truncated': 'Output was truncated; the available partial conclusion is shown.',
      'tool.cancel': 'Cancel review',
      'tool.retrySmaller': 'Retry with smaller context',
      'tool.actionFailed': 'Review action failed.',
      'tool.waiting': 'Waiting for advisor output…',
      'tool.thinking': 'Thinking process',
      'tool.conclusion': 'Advisor conclusion',
      'tool.copy': 'Copy',
      'tool.copied': 'Copied',
      'tool.inspect': 'Inspect call',
      'tool.details': 'Context & prompt',
      'details.loading': 'Loading call details…',
      'details.none': 'No archived request for this call (calls made before the archive feature have none).',
      'details.fetchFailed': 'Could not load the archived request:',
      'details.model': 'Advisor model',
      'details.effort': 'Reasoning',
      'details.budget': 'Output budget',
      'details.kind': 'Review kind',
      'details.kindProgress': 'Periodic',
      'details.kindFinal': 'Final delivery',
      'details.usage': 'Tokens in/out',
      'details.duration': 'Duration',
      'details.system': 'System prompt',
      'details.instruction': 'Task instruction',
      'details.snapshot': 'Injected conversation snapshot',
      'details.stats': '{total} messages · {omitted} omitted · {chars} chars · {images} images · snapshot truncated: {truncated}',
      'details.yes': 'yes',
      'details.no': 'no',
      'details.previewNote': 'Preview shows the first {shown} of {chars} characters.',
      'details.metadataOnly': 'This archive contains metadata only; snapshot preview is disabled.',
      'details.redactions': 'Redactions',
      'details.attempts': 'Attempts',
    }

    const zh = {
      'row.label': '顾问',
      'row.none': '无',
      'row.select': '请选择',
      'row.loading': '正在加载…',
      'row.error': '需要处理',
      'panel.title': '选择顾问',
      'panel.hint': '建议选更强的模型',
      'field.model': '顾问模型',
      'field.effort': '顾问推理等级',
      'field.context': '上下文窗口',
      'field.mode': '介入方式',
      'field.reviewEvery': '定期步数',
      'model.none': '无',
      'model.unavailable': '不在当前模型目录中',
      'menu.search': '搜索模型…',
      'menu.noResults': '没有匹配的模型',
      'effort.default': 'Default',
      'effort.defaultNamed': 'Default（{name}）',
      'context.follows': '根据模型配置',
      'home.notice': '首页选择会保存为新会话默认',
      'mode.onDemand': '按需咨询',
      'mode.proactive': '定期审阅',
      'mode.hybrid': '手动 + 定期 + 交付前',
      'action.save': '保存',
      'action.saveDefault': '保存为新会话默认',
      'action.reset': '恢复默认',
      'action.close': '关闭',
      'action.retryCatalog': '重试加载模型目录',
      'busy.select': '正在保存顾问设置…',
      'busy.reset': '正在恢复默认…',
      'busy.default': '正在保存新会话默认…',
      'notice.select': '顾问设置已更新。',
      'notice.reset': '已为此会话恢复默认设置。',
      'notice.default': '已保存为新会话默认。',
      'state.unsaved': '有未保存的更改',
      'status.error': '顾问审阅失败。',
      'status.incomplete': '顾问审阅不完整。',
      'status.success': '自动顾问审阅已完成。',
      'status.noConcerns': '自动顾问审阅未发现问题。',
      'status.running': '自动顾问审阅正在进行。',
      'status.cancelled': '顾问审阅已取消。',
      'limits.title': '实际审阅限制',
      'limits.summary': '快照 {snapshot} 字符 · 单条消息 {message} 字符 · 单次尝试 {attempt} 秒 · 总计 {total} 秒',
      'catalog.loading': '正在加载当前模型目录…',
      'catalog.empty': '当前模型目录中没有可用的顾问模型。',
      'catalog.providerFailure': '{name}：{message}',
      'error.generic': '顾问请求失败。',
      'error.transport': '请求未送达 Harness，请检查此窗口的连接后重试。',
      'error.http': 'Harness 返回了 HTTP 错误。',
      'error.malformed': 'Harness 返回了无效的顾问响应。',
      'error.catalog': '无法加载当前模型目录。',
      'error.steps': '请输入 1 到 1000 之间的整数。',
      'error.configuration': '顾问配置错误：{message}',
      'tool.title': '咨询顾问',
      'tool.inProgress': '进行中',
      'tool.error': '失败',
      'tool.stopped': '已停止',
      'tool.incomplete': '不完整',
      'tool.reviewId': '审阅',
      'tool.attempt': '尝试',
      'tool.phase': '阶段',
      'tool.elapsed': '耗时',
      'tool.verdict': '结论',
      'tool.diagnostics': '诊断',
      'tool.truncated': '输出已截断，当前显示保留的部分结论。',
      'tool.cancel': '取消审阅',
      'tool.retrySmaller': '缩小上下文重试',
      'tool.actionFailed': '审阅操作失败。',
      'tool.waiting': '等待顾问输出…',
      'tool.thinking': '思考过程',
      'tool.conclusion': '顾问结论',
      'tool.copy': '复制',
      'tool.copied': '已复制',
      'tool.inspect': '查看详情',
      'tool.details': '上下文与提示词',
      'details.loading': '正在加载调用详情…',
      'details.none': '此调用没有归档(早于归档功能上线的调用无档案)。',
      'details.fetchFailed': '无法加载归档请求:',
      'details.model': '顾问模型',
      'details.effort': '推理等级',
      'details.budget': '输出预算',
      'details.kind': '审阅类型',
      'details.kindProgress': '定期审阅',
      'details.kindFinal': '交付前审阅',
      'details.usage': 'token 入/出',
      'details.duration': '耗时',
      'details.system': '系统提示词',
      'details.instruction': '任务指令',
      'details.snapshot': '注入的对话快照',
      'details.stats': '{total} 条消息 · 省略 {omitted} 条 · {chars} 字符 · {images} 张图片 · 快照截断:{truncated}',
      'details.yes': '是',
      'details.no': '否',
      'details.previewNote': '预览仅显示前 {shown} 字符,完整快照共 {chars} 字符。',
      'details.metadataOnly': '此归档仅包含元数据，快照预览已停用。',
      'details.redactions': '脱敏数量',
      'details.attempts': '尝试次数',
    }

    const STYLES = `
      .dsh-am-root{min-width:0;box-sizing:border-box;border-top:1px solid var(--dsw-alias-border-l1);
        color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13,13px/20px inherit)}
      .dsh-am-root *{box-sizing:border-box}
      .dsh-am-trigger{appearance:none;width:100%;min-width:0;display:flex;align-items:center;gap:8px;
        padding:9px 12px;border:0;background:transparent;color:var(--dsw-alias-label-primary);
        text-align:start;cursor:pointer;font:inherit}
      .dsh-am-trigger:hover{background:var(--dsw-alias-interactive-bg-hover)}
      .dsh-am-trigger:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);
        outline-offset:-2px;background:var(--dsw-alias-interactive-bg-hover)}
      .dsh-am-label{flex:none;font:var(--dsw-font-xs-strong-13,500 13px/20px inherit)}
      .dsh-am-summary{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
        text-align:end;color:var(--dsw-alias-label-secondary)}
      .dsh-am-summary[data-error="true"]{color:var(--dsw-alias-state-error-primary)}
      .dsh-am-chevron{flex:none;color:var(--dsw-alias-label-secondary);transition:transform 120ms ease}
      .dsh-am-chevron[data-expanded="true"]{transform:rotate(180deg)}
      .dsh-am-panel{display:grid;gap:14px;max-height:min(460px,60vh);overflow-y:auto;
        padding:12px;border-top:1px solid var(--dsw-alias-border-l1);
        background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
      .dsh-am-dialog-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
      .dsh-am-heading{display:grid;gap:3px}
      .dsh-am-title{margin:0;font:var(--dsw-font-base-strong-16,500 16px/24px inherit);
        color:var(--dsw-alias-label-primary)}
      .dsh-am-hint{margin:0;color:var(--dsw-alias-label-secondary);
        font:var(--dsw-font-xxs-12,12px/18px inherit)}
      .dsh-am-fields{display:grid;grid-template-columns:minmax(110px,.8fr) minmax(0,1.5fr);
        align-items:center;gap:0 12px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);
        border-radius:var(--dsw-radius-panel,12px);background:var(--dsw-alias-bg-layer-2)}
      .dsh-am-fields>*{min-width:0;min-height:50px;padding:9px 4px;border-bottom:1px solid var(--dsw-alias-border-l1);
        display:flex;align-items:center}
      .dsh-am-fields>*:nth-last-child(-n+2){border-bottom:0}
      .dsh-am-field-label{color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-strong-13,500 13px/20px inherit)}
      .dsh-am-readonly{justify-content:flex-end;text-align:end;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
      .dsh-am-select,.dsh-am-input{appearance:none;width:100%;min-width:0;min-height:32px;
        padding:4px 6px;border:0;border-radius:var(--dsw-radius-control,6px);background:transparent;
        color:var(--dsw-alias-label-primary);font:inherit;text-align:end}
      .dsh-am-select{cursor:pointer}
      .dsh-am-select:hover:not(:disabled),.dsh-am-input:hover:not(:disabled){
        background:var(--dsw-alias-interactive-bg-hover)}
      .dsh-am-select:focus-visible,.dsh-am-input:focus-visible,.dsh-am-button:focus-visible{
        outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
      .dsh-am-select:disabled,.dsh-am-input:disabled{opacity:.55;cursor:default}
      .dsh-am-input{appearance:textfield}
      .dsh-am-select-wrap{position:relative;width:100%;min-width:0}
      .dsh-am-select-wrap[data-open="true"]{z-index:100}
      .dsh-am-menu-trigger{appearance:none;width:100%;min-width:0;min-height:32px;display:flex;align-items:center;
        justify-content:flex-end;gap:8px;padding:4px 6px;border:0;background:transparent;
        color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;text-align:end}
      .dsh-am-menu-trigger:hover:not(:disabled){background:transparent}
      .dsh-am-menu-trigger:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
      .dsh-am-menu-trigger:disabled{cursor:default;opacity:.55}
      .dsh-am-menu-value{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .dsh-am-menu-value[data-placeholder="true"]{color:var(--dsw-alias-label-secondary)}
      .dsh-am-menu-list{position:fixed;z-index:1300;box-sizing:border-box;
        max-width:calc(100vw - 24px);overflow-y:auto;padding:6px;
        border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-panel,12px);
        background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-prominent);
        color:var(--dsw-alias-label-primary)}
      .dsh-am-menu-list[data-placement="up"]{top:auto;bottom:calc(100% + 6px)}
      .dsh-am-menu-search{width:100%;box-sizing:border-box;margin:0 0 6px;padding:8px 9px;border:0;
        border-bottom:1px solid var(--dsw-alias-border-l1);outline:none;background:transparent;
        color:var(--dsw-alias-label-primary);font:var(--dsw-font-xxs-12,12px/18px inherit)}
      .dsh-am-menu-search:focus{border-bottom-color:var(--dsw-alias-state-business-primary)}
      .dsh-am-menu-section{padding:9px 8px 5px;color:var(--dsw-alias-label-tertiary);
        font:var(--dsw-font-xxs-12,12px/18px inherit)}
      .dsh-am-menu-option{appearance:none;width:100%;display:flex;align-items:center;gap:8px;
        padding:8px;border:0;border-radius:var(--dsw-radius-control,6px);background:transparent;
        color:var(--dsw-alias-label-primary);text-align:start;cursor:pointer;font:inherit}
      .dsh-am-menu-option:hover,.dsh-am-menu-option[data-active="true"]{background:var(--dsw-alias-interactive-bg-hover)}
      .dsh-am-menu-option[aria-selected="true"]{background:var(--dsw-alias-interactive-bg-active)}
      .dsh-am-menu-option:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-2px}
      .dsh-am-menu-option-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .dsh-am-menu-check{flex:none;color:var(--dsw-alias-state-business-primary)}
      .dsh-am-menu-empty{padding:12px 8px;color:var(--dsw-alias-label-secondary)}
      .dsh-am-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px}
      .dsh-am-button{appearance:none;min-height:30px;padding:4px 10px;
        border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-control,6px);
        background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;font:inherit}
      .dsh-am-button[data-primary="true"]{border-color:transparent;min-height:34px;padding:6px 16px;
        background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);font-weight:500}
      .dsh-am-button[data-primary="true"]:hover:not(:disabled){background:var(--dsw-alias-label-primary);opacity:.9}
      .dsh-am-close{appearance:none;flex:none;width:30px;height:30px;padding:0;border:0;
        border-radius:var(--dsw-radius-control,6px);background:transparent;color:var(--dsw-alias-label-secondary);
        cursor:pointer;font:24px/28px inherit}
      .dsh-am-close:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .dsh-am-close:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
      .dsh-am-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
      .dsh-am-button:disabled{opacity:.55;cursor:default}
      .dsh-am-button[data-compact="true"]{min-height:26px;padding:2px 8px;
        font:var(--dsw-font-xxs-12,12px/18px inherit)}
      .dsh-am-meta,.dsh-am-note,.dsh-am-notice,.dsh-am-error,.dsh-am-status{margin:0;
        overflow-wrap:anywhere;font:var(--dsw-font-xxs-12,12px/18px inherit)}
      .dsh-am-meta,.dsh-am-note{color:var(--dsw-alias-label-secondary)}
      .dsh-am-notice{color:var(--dsw-alias-state-success-primary,var(--dsw-alias-label-secondary))}
      .dsh-am-error{color:var(--dsw-alias-state-error-primary)}
      .dsh-am-status{display:grid;gap:3px;padding:8px 10px;
        border-radius:var(--dsw-radius-control,6px);background:var(--dsw-alias-bg-layer-2);
        color:var(--dsw-alias-label-secondary)}
      .dsh-am-status[data-state="error"],.dsh-am-status[data-state="incomplete"]{color:var(--dsw-alias-state-error-primary)}
      .dsh-am-status[data-state="success"]{color:var(--dsw-alias-state-success-primary,var(--dsw-alias-label-secondary))}
      .dsh-am-limits{display:grid;gap:3px;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l1);
        color:var(--dsw-alias-label-secondary)}
      .dsh-am-catalog-error{display:flex;align-items:flex-start;flex-wrap:wrap;gap:8px}
      .dsh-am-backdrop{position:fixed;inset:0;z-index:1100;display:flex;align-items:center;justify-content:center;
        box-sizing:border-box;padding:24px;background:var(--dsw-alias-bg-mask-1)}
      .dsh-am-dialog{width:min(520px,100%);max-height:min(760px,85vh);overflow:auto;
        border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-panel,14px);
        box-shadow:var(--dsw-elevation-prominent);padding:18px}
      .dsh-am-t-card{display:flex;flex-direction:column;min-width:0}
      .dsh-am-t-root{appearance:none;width:100%;min-width:0;display:flex;align-items:center;
        height:calc(24px + var(--dsh-content-font-delta,0px));padding:0;border:0;background:transparent;
        color:var(--dsw-alias-label-tertiary);text-align:start;font:inherit;cursor:pointer;transition:color .1s}
      .dsh-am-t-root:hover:not(:disabled){color:var(--dsw-alias-label-secondary)}
      .dsh-am-t-root:disabled{cursor:default}
      .dsh-am-t-root:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-2px}
      .dsh-am-t-leading{flex:none;position:relative;display:inline-flex;align-items:center;justify-content:center;
        width:calc(16px + var(--dsh-content-font-delta,0px));height:calc(16px + var(--dsh-content-font-delta,0px));
        margin-right:6px;color:inherit}
      .dsh-am-t-leading svg{width:calc(14px + var(--dsh-content-font-delta,0px));height:calc(14px + var(--dsh-content-font-delta,0px))}
      .dsh-am-t-leading .dsh-am-chevron{color:inherit}
      .dsh-am-t-iconIdle{display:inline-flex;opacity:1;transition:opacity .1s}
      .dsh-am-t-chevronHover{position:absolute;inset:0;margin:auto;display:inline-flex;align-items:center;
        justify-content:center;opacity:0;transition:opacity .1s;color:inherit}
      .dsh-am-t-root:hover:not(:disabled) .dsh-am-t-iconIdle,
      .dsh-am-t-root[aria-expanded="true"] .dsh-am-t-iconIdle{opacity:0}
      .dsh-am-t-root:hover:not(:disabled) .dsh-am-t-chevronHover,
      .dsh-am-t-root[aria-expanded="true"] .dsh-am-t-chevronHover{opacity:1}
      .dsh-am-t-title{flex:none;font-weight:400;font-size:var(--dsh-content-font-size-secondary,13px);
        line-height:calc(24px + var(--dsh-content-font-delta,0px))}
      .dsh-am-t-sep{flex:none;width:2px;height:2px;border-radius:1px;margin:0 8px;background:var(--dsw-alias-label-caption)}
      .dsh-am-t-summary{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:6px;overflow:hidden;
        white-space:nowrap;font-size:var(--dsh-content-font-size-secondary,13px);
        line-height:calc(24px + var(--dsh-content-font-delta,0px))}
      .dsh-am-t-card[data-state="error"] .dsh-am-t-summary{color:var(--dsw-alias-state-error-primary)}
      .dsh-am-t-card[data-state="stopped"] .dsh-am-t-summary{color:var(--dsw-alias-state-warn-label)}
      .dsh-am-t-review{display:grid;gap:4px;margin:4px 0 4px 4px;padding:8px 12px;
        border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-control,6px);
        color:var(--dsw-alias-label-secondary);font-size:var(--dsh-content-font-size-secondary,13px)}
      .dsh-am-t-reviewMeta{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0}
      .dsh-am-t-reviewLabel{color:var(--dsw-alias-label-caption)}
      .dsh-am-t-diagnostics{margin:0;padding-left:20px;overflow-wrap:anywhere}
      .dsh-am-t-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
      .dsh-am-t-dot{flex:none;width:6px;height:6px;border-radius:50%;
        background:var(--dsw-alias-state-business-primary);animation:dsh-am-pulse 1.2s ease-in-out infinite}
      @keyframes dsh-am-pulse{0%,100%{opacity:.35}50%{opacity:1}}
      .dsh-am-t-bodyWrap{display:flex;flex-direction:column}
      .dsh-am-t-ioCard{display:flex;flex-direction:column;margin:4px 0 4px 4px;
        border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,12px);
        background:var(--dsw-alias-markdown-code-block);font:var(--dsw-font-markdown-code-block-small)}
      .dsh-am-t-ioText{margin:0;padding:12px 16px;max-height:260px;overflow:auto;white-space:pre-wrap;
        overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary);line-height:1.7}
      .dsh-am-t-ioText[data-error="true"]{color:var(--dsw-alias-state-error-primary)}
      .dsh-am-md{padding:4px 16px 12px;color:var(--dsw-alias-label-primary);
        font-size:var(--dsh-content-font-size-secondary,13px);line-height:1.7;overflow-wrap:anywhere}
      .dsh-am-md[data-error="true"]{color:var(--dsw-alias-state-error-primary)}
      .dsh-am-md-thinking{color:var(--dsw-alias-label-secondary)}
      .dsh-am-md-p{margin:6px 0}
      .dsh-am-md-h1,.dsh-am-md-h2,.dsh-am-md-h3,.dsh-am-md-h4{margin:12px 0 6px;font-weight:600;color:inherit}
      .dsh-am-md-h1{font-size:16px}.dsh-am-md-h2{font-size:15px}.dsh-am-md-h3{font-size:14px}.dsh-am-md-h4{font-size:13px}
      .dsh-am-md-list{margin:6px 0;padding-left:22px}
      .dsh-am-md-list li{margin:3px 0}
      .dsh-am-md-code{padding:1px 4px;border-radius:4px;background:var(--dsw-alias-bg-layer-2);
        font-family:var(--ds-font-family-code);font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px)}
      .dsh-am-md-fence{margin:8px 0;padding:8px 10px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);
        overflow:auto;white-space:pre-wrap;font-family:var(--ds-font-family-code);
        font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:1.6}
      .dsh-am-md-quote{margin:8px 0;padding-left:10px;border-left:2px solid var(--dsw-alias-border-l2);
        color:var(--dsw-alias-label-secondary)}
      .dsh-am-md-hr{border:0;border-top:.5px solid var(--dsw-alias-border-l1);margin:10px 0}
      .dsh-am-md a{color:var(--dsw-alias-state-business-primary)}
      .dsh-am-t-cardHead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-right:12px}
      .dsh-am-t-copy{appearance:none;border:0;background:transparent;padding:2px 6px;border-radius:4px;
        color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;cursor:pointer}
      .dsh-am-t-copy:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .dsh-am-t-thinkToggle{appearance:none;display:flex;align-items:center;gap:6px;margin:6px 0 2px 4px;
        padding:2px 6px;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary);
        font-size:var(--dsh-content-font-size-secondary,13px);cursor:pointer}
      .dsh-am-t-thinkToggle:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .dsh-am-t-section + .dsh-am-t-ioText{padding-top:4px}
      .dsh-am-t-inspect{appearance:none;display:inline-flex;align-self:flex-start;align-items:center;gap:4px;
        margin:4px 0 2px 4px;padding:2px 8px;border:.5px solid var(--dsw-alias-border-l3);border-radius:999px;
        background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);
        font-size:11px;line-height:16px;cursor:pointer;opacity:0;transition:opacity .1s}
      .dsh-am-t-inspect:focus-visible{opacity:1}
      .dsh-am-t-card:hover .dsh-am-t-inspect{opacity:1}
      .dsh-am-t-inspect:hover{background:var(--dsw-alias-interactive-bg-hover-solid);color:var(--dsw-alias-label-primary)}
      .dsh-am-t-footer{display:flex;align-items:center;gap:8px;margin:4px 0 2px 4px}
      .dsh-am-t-footer .dsh-am-t-inspect{margin:0}
      .dsh-am-t-detailsToggle{appearance:none;border:0;background:transparent;padding:2px 8px;border-radius:999px;
        color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;cursor:pointer}
      .dsh-am-t-detailsToggle:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .dsh-am-t-detailsToggle:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
      .dsh-am-t-details{margin-top:4px}
      .dsh-am-t-meta{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;padding:12px 16px;
        border-bottom:.5px solid var(--dsw-alias-border-l2);font-size:var(--dsh-content-font-size-secondary,13px)}
      .dsh-am-t-metaLabel{color:var(--dsw-alias-label-caption)}
      .dsh-am-t-metaValue{color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
      .dsh-am-t-section{margin:0;padding:10px 16px 0;color:var(--dsw-alias-label-caption);
        font-size:var(--dsh-content-font-size-secondary,13px)}
      .dsh-am-t-stats{padding:4px 16px 0}
      .dsh-am-t-snapshot{max-height:320px}
      @media (hover:none){.dsh-am-t-inspect{opacity:1}}
      .dsh-am-t-visuallyHidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
      @media (max-width:360px){.dsh-am-fields{grid-template-columns:1fr;gap:5px}
        .dsh-am-field-label{margin-top:4px}}
      @media (prefers-reduced-motion:reduce){.dsh-am-chevron{transition:none}.dsh-am-t-dot{animation:none}
        .dsh-am-t-root,.dsh-am-t-iconIdle,.dsh-am-t-chevronHover,.dsh-am-t-inspect{transition:none}}
    `

    function isObject(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value)
    }

    function errorDetail(error) {
      if (typeof error === 'string') return error
      if (isObject(error) && typeof error.message === 'string') return error.message
      return ''
    }

    function normalizeFailure(result, fallbackCode = 'generic') {
      const source = isObject(result) ? result : {}
      const code = typeof source.code === 'string'
        ? source.code
        : (isObject(source.error) && typeof source.error.code === 'string' ? source.error.code : fallbackCode)
      return {
        code,
        detail: errorDetail(source.error) || errorDetail(source.message),
      }
    }

    function messageFor(failure, t) {
      if (failure === null || failure === undefined) return ''
      const code = typeof failure.code === 'string' ? failure.code : 'generic'
      const known = ['transport', 'http', 'malformed', 'catalog', 'steps']
      const base = t(known.includes(code) ? `error.${code}` : 'error.generic')
      return failure.detail ? `${base} ${failure.detail}` : base
    }

    function report(reportFailure, message) {
      if (typeof reportFailure !== 'function') return
      try {
        reportFailure(message)
      } catch (error) {
        console.warn('[advisor-mode] reportFailure failed', error)
      }
    }

    /* Optional Desktop/static-page carrier; ordinary Web uses same-origin fetch. */
    function pageCarrier() {
      try {
        const transport = globalThis.__DSH_TRANSPORT__
        return transport !== null && typeof transport === 'object' && typeof transport.fetch === 'function'
          ? transport.fetch
          : undefined
      } catch {
        return undefined
      }
    }

    /** Call one Host route and always normalize transport/HTTP/JSON failures. */
    async function callHost(method, action, body) {
      try {
        const query = `?sessionId=${encodeURIComponent(body.sessionId)}`
        const route = `${ROUTE}/${action}${query}`
        const init = {
          method,
          credentials: 'same-origin',
          headers: method === 'POST'
            ? { accept: 'application/json', 'content-type': 'application/json' }
            : { accept: 'application/json' },
        }
        if (method === 'POST') init.body = JSON.stringify(body)
        const url = new URL(route, document.baseURI).href
        const carrier = pageCarrier()
        const response = carrier === undefined
          ? await fetch(url, init)
          : await carrier(url, init)
        let payload = null
        try {
          payload = await response.json()
        } catch {
          payload = null
        }
        if (response.ok === false) {
          if (isObject(payload) && payload.ok === false) return payload
          return {
            ok: false,
            code: 'http',
            error: errorDetail(isObject(payload) ? payload.error : '') || `HTTP ${response.status}`,
          }
        }
        if (isObject(payload)) return payload
        return { ok: false, code: 'malformed' }
      } catch (error) {
        return {
          ok: false,
          code: 'transport',
          error: error instanceof Error ? error.message : String(error),
        }
      }
    }

    function isStateResult(result) {
      return isObject(result) && result.ok === true
        && isObject(result.selection) && isObject(result.defaults)
    }

    function normalizeSelection(value) {
      const source = isObject(value) ? value : {}
      return {
        provider: typeof source.provider === 'string' ? source.provider : '',
        model: typeof source.model === 'string' ? source.model : '',
        reasoningEffort: typeof source.reasoningEffort === 'string' ? source.reasoningEffort : '',
        mode: source.mode === 'proactive' || source.mode === 'hybrid' ? source.mode : 'on-demand',
        reviewEverySteps: Number.isSafeInteger(source.reviewEverySteps) && source.reviewEverySteps > 0
          ? source.reviewEverySteps
          : 1,
      }
    }

    function formatContextWindow(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return ''
      if (value >= 1000000 && value % 1000000 === 0) return `${value / 1000000}M`
      if (value >= 1000) return `${Math.round(value / 1000)}K`
      return String(value)
    }

    function formatDuration(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return ''
      if (value < 1000) return `${Math.round(value)} ms`
      return `${(value / 1000).toFixed(value < 10000 ? 1 : 0)} s`
    }

    function diagnosticText(diagnostic) {
      if (typeof diagnostic === 'string') return diagnostic
      if (!isObject(diagnostic)) return String(diagnostic ?? '')
      const parts = []
      if (typeof diagnostic.phase === 'string') parts.push(diagnostic.phase)
      if (Number.isSafeInteger(diagnostic.attempt)) parts.push(`#${diagnostic.attempt}`)
      if (typeof diagnostic.durationMs === 'number') parts.push(formatDuration(diagnostic.durationMs))
      if (typeof diagnostic.detail === 'string') parts.push(diagnostic.detail)
      return parts.join(' · ')
    }

    function modelValue(provider, model) {
      return JSON.stringify([provider, model])
    }

    function parseModelValue(value) {
      try {
        const parsed = JSON.parse(value)
        if (Array.isArray(parsed) && parsed.length === 2
          && typeof parsed[0] === 'string' && typeof parsed[1] === 'string') {
          return { provider: parsed[0], model: parsed[1] }
        }
      } catch {
        // Only values generated by modelValue are supplied by this select.
      }
      return null
    }

    function catalogGroups(catalog) {
      if (!isObject(catalog) || !Array.isArray(catalog.groups)) return []
      return catalog.groups.filter(group => isObject(group) && Array.isArray(group.models))
    }

    function findModel(catalog, provider, modelId) {
      for (const group of catalogGroups(catalog)) {
        for (const model of group.models) {
          if (isObject(model) && group.id === provider && model.id === modelId) return { group, model }
        }
      }
      return null
    }

    function Chevron({ expanded }) {
      return h('svg', {
        className: 'dsh-am-chevron',
        'data-expanded': expanded ? 'true' : 'false',
        width: 14,
        height: 14,
        viewBox: '0 0 14 14',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      }, h('path', {
        d: 'M3.5 5.25 7 8.75l3.5-3.5',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    function SelectMenu({ id, value, options, disabled, placeholder, onChange, placement = 'down', searchPlaceholder, emptyLabel }) {
      const [open, setOpen] = React.useState(false)
      const [query, setQuery] = React.useState('')
      const [activeValue, setActiveValue] = React.useState(value)
      const [menuStyle, setMenuStyle] = React.useState({})
      const rootRef = React.useRef(null)
      const triggerRef = React.useRef(null)
      const searchRef = React.useRef(null)
      const menuRef = React.useRef(null)
      const selected = options.find(option => option.value === value)
      const label = value === '' && placeholder !== undefined ? placeholder : selected?.label ?? placeholder
      const searchable = options.length > 4 && typeof searchPlaceholder === 'string'
      const needle = query.trim().toLowerCase()
      const filtered = options.filter(option => {
        if (needle === '') return true
        const text = option.label.toLowerCase()
        let at = 0
        for (const character of needle) {
          at = text.indexOf(character, at)
          if (at < 0) return false
          at += 1
        }
        return true
      })

      const updatePosition = () => {
        const rect = triggerRef.current?.getBoundingClientRect()
        if (rect === undefined) return
        const width = Math.min(Math.max(300, rect.width), window.innerWidth - 24)
        const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))
        const below = Math.max(0, window.innerHeight - rect.bottom - 12)
        const above = Math.max(0, rect.top - 12)
        const upwards = placement === 'up' || (below < 220 && above > below)
        setMenuStyle({
          left, width,
          maxHeight: Math.max(120, Math.min(320, upwards ? above : below)),
          ...upwards ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 },
        })
      }

      React.useEffect(() => {
        if (disabled) setOpen(false)
      }, [disabled])
      React.useEffect(() => {
        if (!open) return undefined
        setQuery('')
        setActiveValue(value)
        const closeOutside = event => {
          if (rootRef.current?.contains(event.target) !== true
            && menuRef.current?.contains(event.target) !== true) setOpen(false)
        }
        updatePosition()
        document.addEventListener('mousedown', closeOutside)
        window.addEventListener('resize', updatePosition)
        document.addEventListener('scroll', updatePosition, true)
        if (searchable) searchRef.current?.focus({ preventScroll: true })
        else menuRef.current?.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true })
        return () => {
          document.removeEventListener('mousedown', closeOutside)
          window.removeEventListener('resize', updatePosition)
          document.removeEventListener('scroll', updatePosition, true)
        }
      }, [open])
      React.useEffect(() => {
        if (!open) return
        const active = menuRef.current?.querySelector('[data-active="true"]')
        const menu = menuRef.current
        if (active && menu) {
          const activeRect = active.getBoundingClientRect()
          const menuRect = menu.getBoundingClientRect()
          if (activeRect.top < menuRect.top) menu.scrollTop -= menuRect.top - activeRect.top
          else if (activeRect.bottom > menuRect.bottom) menu.scrollTop += activeRect.bottom - menuRect.bottom
        }
        if (!searchable) active?.focus({ preventScroll: true })
      }, [activeValue, open, query])

      const choose = option => {
        if (option.disabled) return
        onChange(option.value)
        setOpen(false)
        triggerRef.current?.focus({ preventScroll: true })
      }
      const move = (event, direction) => {
        event.preventDefault()
        if (!open) setOpen(true)
        const enabled = filtered.filter(option => !option.disabled)
        if (enabled.length === 0) return
        const current = enabled.findIndex(option => option.value === activeValue)
        const next = current < 0 ? (direction > 0 ? 0 : enabled.length - 1)
          : (current + direction + enabled.length) % enabled.length
        setActiveValue(enabled[next].value)
      }
      const renderOption = (option, index) => {
        const showSection = option.section !== undefined
          && (index === 0 || option.section !== filtered[index - 1]?.section)
        return h(React.Fragment, { key: `${option.value}:${index}` },
          showSection ? h('div', { className: 'dsh-am-menu-section' }, option.section) : null,
          h('button', {
            type: 'button', className: 'dsh-am-menu-option', role: 'option',
            'aria-selected': option.value === value,
            'data-active': option.value === activeValue ? 'true' : 'false',
            disabled: option.disabled,
            onMouseEnter: () => { setActiveValue(option.value) },
            onFocus: () => { setActiveValue(option.value) },
            onClick: () => { choose(option) },
          },
          h('span', { className: 'dsh-am-menu-option-label' }, option.label),
          option.value === value ? h('span', { className: 'dsh-am-menu-check', 'aria-hidden': 'true' }, '✓') : null))
      }
      const portalMenu = tree => createPortal === null ? tree : createPortal(tree, document.body)
      return h('div', {
        ref: rootRef, className: 'dsh-am-select-wrap', 'data-open': open ? 'true' : 'false',
        onKeyDown: event => {
          if (event.key === 'Escape' && open) {
            event.preventDefault(); event.stopPropagation(); setOpen(false); triggerRef.current?.focus({ preventScroll: true })
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            move(event, event.key === 'ArrowDown' ? 1 : -1)
          } else if (event.key === 'Enter' && open) {
            event.preventDefault()
            const active = filtered.find(option => option.value === activeValue && !option.disabled)
            if (active !== undefined) choose(active)
          } else if (event.key === 'Tab') setOpen(false)
        },
      },
      h('button', {
        ref: triggerRef, id, type: 'button', className: 'dsh-am-menu-trigger',
        disabled, 'aria-haspopup': 'listbox', 'aria-expanded': open,
        onClick: () => { if (!disabled) setOpen(value => !value) },
      },
      h('span', { className: 'dsh-am-menu-value', 'data-placeholder': value === '' ? 'true' : 'false' }, label),
      h(Chevron, { expanded: open })),
      open ? portalMenu(h('div', {
        ref: menuRef, className: 'dsh-am-menu-list scrollable', 'data-placement': placement,
        style: { ...menuStyle, visibility: menuStyle.left === undefined ? 'hidden' : 'visible' },
        role: 'listbox', 'aria-labelledby': id,
      },
      searchable ? h('input', {
        ref: searchRef, className: 'dsh-am-menu-search', type: 'text', role: 'searchbox',
        placeholder: searchPlaceholder, value: query, autoComplete: 'off', spellCheck: false,
        onChange: event => {
          const next = event.target.value
          setQuery(next)
          const first = options.find(option => option.label.toLowerCase().includes(next.trim().toLowerCase()))
          setActiveValue(first?.value)
        },
      }) : null,
      filtered.length === 0 ? h('div', { className: 'dsh-am-menu-empty', role: 'status' }, emptyLabel ?? searchPlaceholder) : null,
      filtered.map(renderOption))) : null)
    }

    /** Numeric drafts are committed on blur/Enter, not once per keystroke. */
    function StepCount({ id, value, disabled, onCommit, onInvalid }) {
      const [draft, setDraft] = React.useState(String(value))
      const cancelled = React.useRef(false)
      React.useEffect(() => { setDraft(String(value)) }, [value])

      const commit = () => {
        if (cancelled.current) {
          cancelled.current = false
          return
        }
        const next = Number(draft)
        if (!Number.isSafeInteger(next) || next < 1 || next > 1000 || String(draft).trim() === '') {
          setDraft(String(value))
          onInvalid()
          return
        }
        if (next !== value) onCommit(next)
      }

      return h('input', {
        id,
        className: 'dsh-am-input',
        type: 'number',
        inputMode: 'numeric',
        min: 1,
        max: 1000,
        step: 1,
        value: draft,
        disabled,
        onChange: event => { cancelled.current = false; setDraft(event.target.value) },
        onBlur: commit,
        onKeyDown: event => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') event.stopPropagation()
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          } else if (event.key === 'Escape') {
            cancelled.current = true
            setDraft(String(value))
            event.currentTarget.blur()
          }
        },
      })
    }

    function StatusView({ status, effectiveLimits, t }) {
      const hasStatus = isObject(status) && ['running', 'error', 'incomplete', 'success', 'cancelled'].includes(status.state)
      const limits = isObject(effectiveLimits) ? effectiveLimits : null
      if (!hasStatus && limits === null) return null
      const state = hasStatus ? status.state : 'idle'
      const lines = []
      if (hasStatus) {
        lines.push(state === 'success' && status.noConcerns === true
          ? t('status.noConcerns') : t(`status.${state}`))
        /* Success stays a summary; failures and incomplete reviews retain their
           actionable detail without injecting a successful review's advice. */
        if (state === 'error' || state === 'incomplete') {
          const detail = typeof status.text === 'string' && status.text.trim() !== ''
            ? status.text : status.partialText
          if (typeof detail === 'string' && detail.trim() !== '') lines.push(detail)
          if (typeof status.verdict === 'string' && status.verdict.trim() !== '') lines.push(status.verdict)
        }
      }
      const children = lines.map((line, index) => h('p', {
        key: `status-${index}`,
        className: state === 'error' || state === 'incomplete' ? 'dsh-am-error' : 'dsh-am-note',
      }, line))
      if (limits !== null) {
        children.push(h('div', { key: 'limits', className: 'dsh-am-limits' },
          h('p', { className: 'dsh-am-meta' }, t('limits.title')),
          h('p', { className: 'dsh-am-meta' }, t('limits.summary', {
            snapshot: limits.maxSnapshotChars ?? '—',
            message: limits.maxMessageChars ?? '—',
            attempt: Math.round((limits.attemptTimeoutMs ?? 0) / 1000),
            total: Math.round((limits.timeoutMs ?? 0) / 1000),
          }))))
      }
      return h('div', {
        className: 'dsh-am-status',
        'data-state': state,
        role: state === 'error' || state === 'incomplete' ? 'alert' : 'status',
        'aria-live': state === 'error' || state === 'incomplete' ? 'assertive' : 'polite',
      }, children)
    }

    function AdvisorGlyph() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        d: 'M3 4.2C3 3.54 3.54 3 4.2 3h7.6c.66 0 1.2.54 1.2 1.2v5.6c0 .66-.54 1.2-1.2 1.2H7l-2.9 2.3c-.5.4-1.1.04-1.1-.55V4.2Z',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M5.7 6.1h4.6M5.7 8.5h2.8',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
      }))
    }

    /* Safe markdown subset for advisor output: React elements only, no HTML
       injection. Covers headings, lists, fences, quotes, bold, code, links. */
    function renderMarkdown(text) {
      const lines = String(text ?? '').split('\n')
      const out = []
      let i = 0
      let key = 0
      const inline = s => {
        const nodes = []
        const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\([^)\s]+\))/g
        let last = 0
        let m
        while ((m = re.exec(s)) !== null) {
          if (m.index > last) nodes.push(s.slice(last, m.index))
          const tok = m[0]
          if (tok[0] === '`') nodes.push(h('code', { key: key++, className: 'dsh-am-md-code' }, tok.slice(1, -1)))
          else if (tok[0] === '*') nodes.push(h('strong', { key: key++ }, tok.slice(2, -2)))
          else {
            const mm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok)
            // Advisor text is untrusted: only safe protocols become links.
            const safe = /^(https?:|mailto:)/i.test(mm[2])
            nodes.push(safe
              ? h('a', { key: key++, href: mm[2], target: '_blank', rel: 'noreferrer' }, mm[1])
              : h('span', { key: key++ }, tok))
          }
          last = m.index + tok.length
        }
        if (last < s.length) nodes.push(s.slice(last))
        return nodes
      }
      const isBlockStart = ln => /^(#{1,4}\s|```|>|\s*([-*]|\d+\.)\s)/.test(ln)
      while (i < lines.length) {
        const ln = lines[i]
        if (/^\s*$/.test(ln)) { i++; continue }
        if (/^```/.test(ln)) {
          const buf = []
          i++
          while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++ }
          i++
          out.push(h('pre', { key: key++, className: 'dsh-am-md-fence' }, buf.join('\n')))
          continue
        }
        const head = /^(#{1,4})\s+(.*)$/.exec(ln)
        if (head !== null) {
          out.push(h('div', {
            key: key++, className: `dsh-am-md-h${head[1].length}`,
            role: 'heading', 'aria-level': head[1].length + 1,
          }, inline(head[2])))
          i++
          continue
        }
        if (/^(-{3,}|\*{3,})\s*$/.test(ln)) {
          out.push(h('hr', { key: key++, className: 'dsh-am-md-hr' }))
          i++
          continue
        }
        if (/^>\s?/.test(ln)) {
          const buf = []
          while (i < lines.length && /^>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^>\s?/, '')); i++ }
          out.push(h('blockquote', { key: key++, className: 'dsh-am-md-quote' }, inline(buf.join(' '))))
          continue
        }
        if (/^\s*([-*]|\d+\.)\s+/.test(ln)) {
          const ordered = /^\s*\d+\./.test(ln)
          const items = []
          while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ''))
            i++
            while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
              items[items.length - 1] += ' ' + lines[i].trim()
              i++
            }
          }
          out.push(h(ordered ? 'ol' : 'ul', { key: key++, className: 'dsh-am-md-list' },
            items.map((item, n) => h('li', { key: n }, inline(item)))))
          continue
        }
        const buf = [ln]
        i++
        while (i < lines.length && !/^\s*$/.test(lines[i]) && !isBlockStart(lines[i])) { buf.push(lines[i]); i++ }
        out.push(h('p', { key: key++, className: 'dsh-am-md-p' }, inline(buf.join(' '))))
      }
      return out
    }

    /* Transparency panel: the archived advisor request — route, prompts, and
       the bounded snapshot the advisor actually received. */
    function DetailsPanel({ sessionId, callId, reviewId, t }) {
      const [request, setRequest] = React.useState(undefined)
      const [failure, setFailure] = React.useState('')
      React.useEffect(() => {
        if (typeof sessionId !== 'string') {
          setRequest(null)
          return undefined
        }
        let active = true
        void callHost('POST', 'request', { sessionId, callId }).then(result => {
          if (!active) return
          if (result?.ok === true) {
            setRequest(isObject(result.request) ? result.request : null)
            setFailure('')
          } else {
            setRequest(null)
            setFailure(errorDetail(result?.error))
          }
        })
        return () => { active = false }
      }, [sessionId, callId, reviewId])
      if (request === undefined) return h('p', { className: 'dsh-am-note dsh-am-t-stats', role: 'status' }, t('details.loading'))
      if (request === null) return h('p', { className: 'dsh-am-note dsh-am-t-stats' },
        failure !== '' ? `${t('details.fetchFailed')} ${failure}` : t('details.none'))
      const snap = isObject(request.snapshot) ? request.snapshot : {}
      const hasPreview = typeof snap.preview === 'string'
      const redactions = typeof request.redactions === 'number' ? request.redactions : snap.redactions
      const meta = [
        [t('details.model'), `${request.provider ?? ''} / ${request.model ?? ''}`],
        [t('details.effort'), request.reasoningEffort || t('effort.default')],
        [t('details.budget'), String(request.maxTokens ?? '')],
        [t('details.kind'), request.kind === 'on-demand' ? t('mode.onDemand')
          : request.kind === 'progress' ? t('details.kindProgress') : t('details.kindFinal')],
        ...typeof request.attempts === 'number' ? [[t('details.attempts'), String(request.attempts)]] : [],
        ...typeof redactions === 'number' ? [[t('details.redactions'), String(redactions)]] : [],
        ...typeof request.usageIn === 'number' ? [[t('details.usage'), `${request.usageIn} / ${request.usageOut ?? '?'}`]] : [],
        ...typeof request.durationMs === 'number' ? [[t('details.duration'), formatDuration(request.durationMs)]] : [],
      ]
      return h('div', { className: 'dsh-am-t-ioCard dsh-am-t-details' },
        h('div', { className: 'dsh-am-t-meta' }, meta.map(([label, value], index) => h(React.Fragment, { key: index },
          h('span', { className: 'dsh-am-t-metaLabel' }, label),
          h('span', { className: 'dsh-am-t-metaValue' }, value)))),
        h('p', { className: 'dsh-am-t-section' }, t('details.system')),
        h('pre', { className: 'dsh-am-t-ioText' }, request.system ?? ''),
        h('p', { className: 'dsh-am-t-section' }, t('details.instruction')),
        h('pre', { className: 'dsh-am-t-ioText' }, request.instruction ?? ''),
        h('p', { className: 'dsh-am-t-section' }, t('details.snapshot')),
        h('p', { className: 'dsh-am-note dsh-am-t-stats' }, t('details.stats', {
          total: snap.totalMessages ?? 0,
          omitted: snap.omittedMessages ?? 0,
          chars: snap.chars ?? 0,
          images: snap.images ?? 0,
          truncated: t(snap.truncated === true ? 'details.yes' : 'details.no'),
        })),
        hasPreview && snap.previewTruncated === true ? h('p', { className: 'dsh-am-note dsh-am-t-stats' }, t('details.previewNote', {
          shown: snap.preview.length, chars: snap.chars ?? 0,
        })) : null,
        hasPreview
          ? h('pre', { className: 'dsh-am-t-ioText dsh-am-t-snapshot' }, snap.preview)
          : h('p', { className: 'dsh-am-note dsh-am-t-stats' }, t('details.metadataOnly')))
    }

    function AdvisorToolRow(props) {
      const disclosure = props.useDisclosure()
      const expanded = disclosure.expanded
      const outputId = React.useId()
      const t = typeof props.t === 'function' ? props.t : props.fallbackT
      const phase = props.phase
      const result = phase === 'result' ? props.block : null
      const output = result === null ? ''
        : (Array.isArray(result.content) ? result.content : [])
          .map(block => block?.type === 'text' ? block.text : '')
          .filter(text => typeof text === 'string' && text !== '').join('\n').trim()
      const originalFailed = result?.isError === true
      const originalStopped = !originalFailed && (result?.meta?.stopped === true || result?.error?.code === 'interrupted')
      const originalRunning = phase !== 'result'
      /* Live status belongs to this exact call. A retry keeps the same tool row
         but supersedes the durable tool result with the new review's status. */
      const [live, setLive] = React.useState(null)
      const [detailsOpen, setDetailsOpen] = React.useState(false)
      const [thinkingOpen, setThinkingOpen] = React.useState(true)
      const [copied, setCopied] = React.useState(false)
      const [actionBusy, setActionBusy] = React.useState(null)
      const [actionFailure, setActionFailure] = React.useState('')
      const [retryVersion, setRetryVersion] = React.useState(0)
      const [now, setNow] = React.useState(Date.now())
      const copyTimer = React.useRef(null)
      const reviewRunning = live?.state === 'running'
      const running = originalRunning || reviewRunning
      React.useEffect(() => () => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      }, [])
      React.useEffect(() => {
        if (typeof props.sessionId !== 'string' || typeof props.callId !== 'string') return undefined
        /* Settled rows fetch once when opened; only a running review polls. */
        if (!running && !expanded && live === null) return undefined
        let active = true
        const tick = async () => {
          const statusResult = await callHost('POST', 'status', { sessionId: props.sessionId, callId: props.callId })
          if (!active) return
          setNow(Date.now())
          if (statusResult?.ok === true && isObject(statusResult.status)) setLive(statusResult.status)
        }
        void tick()
        if (!running) return () => { active = false }
        const timer = setInterval(tick, 1000)
        return () => { active = false; clearInterval(timer) }
      }, [originalRunning, running, expanded, live === null, props.sessionId, props.callId, retryVersion])

      const runReviewAction = async action => {
        if (actionBusy !== null || typeof props.sessionId !== 'string' || typeof props.callId !== 'string') return
        setActionBusy(action)
        setActionFailure('')
        const actionResult = action === 'cancel'
          ? await callHost('POST', 'cancel', { sessionId: props.sessionId, callId: props.callId })
          : await callHost('POST', 'retry', { sessionId: props.sessionId, callId: props.callId })
        if (actionResult?.ok !== true) {
          setActionFailure(errorDetail(actionResult?.error) || errorDetail(actionResult?.message) || t('error.generic'))
          setActionBusy(null)
          return
        }
        const nextStatus = isObject(actionResult.status) ? actionResult.status : null
        if (action === 'retry') {
          setRetryVersion(value => value + 1)
          setDetailsOpen(false)
          setLive(nextStatus ?? {
            callId: props.callId,
            kind: live?.kind,
            attempt: Number.isSafeInteger(live?.attempt) ? live.attempt + 1 : 1,
            state: 'running',
            phase: 'queued',
            text: '',
            thinking: '',
            time: Date.now(),
          })
        } else {
          setLive(nextStatus ?? { ...live, state: 'cancelled', phase: 'cancelled', durationMs: Date.now() - (live?.time ?? Date.now()) })
        }
        setNow(Date.now())
        setActionBusy(null)
      }

      const useLive = live !== null && (originalRunning || reviewRunning || retryVersion > 0)
      const failed = useLive ? live.state === 'error' : originalFailed
      const incomplete = useLive && live.state === 'incomplete'
      const stopped = useLive ? live.state === 'cancelled' : originalStopped
      const liveText = useLive && typeof live.text === 'string' ? live.text : ''
      const partialText = useLive && typeof live.partialText === 'string' ? live.partialText : ''
      const originalBody = output !== '' ? output : originalFailed ? (errorDetail(result?.error) || t('tool.error')) : ''
      /* A failure without text blocks still gets an expandable reason. */
      const body = useLive ? (liveText !== '' ? liveText : partialText) : originalBody
      /* Settled rows keep both halves: reasoning rides durable result meta until
         a retry replaces it with the new review's streamed reasoning. */
      const thinkingText = useLive
        ? (typeof live.thinking === 'string' ? live.thinking : '')
        : originalRunning ? '' : typeof result?.meta?.thinking === 'string' ? result.meta.thinking.trim() : ''
      const conclusionText = body
      const copyConclusion = () => {
        if (typeof navigator === 'undefined' || navigator.clipboard === undefined) return
        navigator.clipboard.writeText(conclusionText).then(() => {
          setCopied(true)
          if (copyTimer.current !== null) clearTimeout(copyTimer.current)
          copyTimer.current = setTimeout(() => { setCopied(false) }, 1500)
        }).catch(() => {})
      }
      const summary = running ? t('tool.inProgress')
        : failed ? t('tool.error') : incomplete ? t('tool.incomplete') : stopped ? t('tool.stopped') : ''
      const state = failed || incomplete ? 'error' : stopped ? 'stopped' : running ? 'running' : 'success'
      const expandable = running || !originalRunning || body !== '' || live !== null
      const elapsed = live === null ? null
        : reviewRunning && typeof live.time === 'number' ? Math.max(0, now - live.time)
          : typeof live.durationMs === 'number' ? live.durationMs
            : typeof live.queueMs === 'number' ? live.queueMs : null
      const elapsedText = formatDuration(elapsed)
      const diagnostics = live !== null && Array.isArray(live.diagnostics) ? live.diagnostics : []
      const reviewMeta = live === null ? [] : [
        ...live.reviewId !== undefined && live.reviewId !== null ? [[t('tool.reviewId'), String(live.reviewId)]] : [],
        ...Number.isSafeInteger(live.attempt) ? [[t('tool.attempt'), String(live.attempt)]] : [],
        ...typeof live.phase === 'string' && live.phase !== '' ? [[t('tool.phase'), live.phase]] : [],
        ...elapsedText !== '' ? [[t('tool.elapsed'), elapsedText]] : [],
      ]
      /* The transcript row must style itself: AdvisorOptions (the only other
         STYLES carrier) mounts only while the model menu or dialog is open. */
      return h('div', { className: 'dsh-am-t-card', 'data-state': state },
        h('style', null, STYLES),
        h('button', {
          type: 'button', className: 'dsh-am-t-root', disabled: !expandable,
          'aria-expanded': expanded,
          ...expandable && expanded ? { 'aria-controls': outputId } : {},
          onClick: disclosure.toggle,
        },
        h('span', { className: 'dsh-am-t-leading', 'aria-hidden': 'true' },
          h('span', { className: 'dsh-am-t-iconIdle' }, h(AdvisorGlyph, null)),
          h('span', { className: 'dsh-am-t-chevronHover' }, h(Chevron, { expanded }))),
        h('span', { className: 'dsh-am-t-title' }, t('tool.title')),
        summary !== '' ? h(React.Fragment, null,
          h('span', { className: 'dsh-am-t-sep', 'aria-hidden': 'true' }),
          h('span', { className: 'dsh-am-t-summary' },
            running ? h('span', { className: 'dsh-am-t-dot', 'aria-hidden': 'true' }) : null,
            summary)) : null),
        running ? h('span', { className: 'dsh-am-t-visuallyHidden', role: 'status' }, t('tool.inProgress')) : null,
        expanded && expandable ? h('div', { className: 'dsh-am-t-bodyWrap' },
          live !== null ? h('div', { className: 'dsh-am-t-review', role: 'status', 'aria-live': 'polite' },
            reviewMeta.length > 0 ? h('p', { className: 'dsh-am-t-reviewMeta' }, reviewMeta.map(([label, value], index) =>
              h('span', { key: index }, h('span', { className: 'dsh-am-t-reviewLabel' }, `${label}: `), value))) : null,
            typeof live.verdict === 'string' && live.verdict !== ''
              ? h('p', { className: 'dsh-am-note' }, h('span', { className: 'dsh-am-t-reviewLabel' }, `${t('tool.verdict')}: `), live.verdict) : null,
            diagnostics.length > 0 ? h(React.Fragment, null,
              h('p', { className: 'dsh-am-note' }, t('tool.diagnostics')),
              h('ul', { className: 'dsh-am-t-diagnostics' }, diagnostics.map((diagnostic, index) =>
                h('li', { key: index }, diagnosticText(diagnostic))))) : null) : null,
          h('div', { className: 'dsh-am-t-ioCard' },
            h('div', { className: 'dsh-am-t-cardHead' },
              h('p', { className: 'dsh-am-t-section' }, t('tool.conclusion')),
              conclusionText !== '' ? h('button', {
                type: 'button', className: 'dsh-am-t-copy', onClick: copyConclusion,
              }, copied ? t('tool.copied') : t('tool.copy')) : null),
            h('div', { id: outputId, className: 'dsh-am-md', 'data-error': failed || incomplete ? 'true' : undefined },
              conclusionText !== '' ? renderMarkdown(conclusionText)
                : h('p', { className: 'dsh-am-md-p' }, running ? t('tool.waiting') : ''))),
          useLive && live.truncated === true ? h('p', { className: 'dsh-am-note dsh-am-t-stats' }, t('tool.truncated')) : null,
          thinkingText !== '' || running ? h(React.Fragment, null,
            h('button', {
              type: 'button', className: 'dsh-am-t-thinkToggle',
              'aria-expanded': thinkingOpen, onClick: () => { setThinkingOpen(value => !value) },
            }, h(Chevron, { expanded: thinkingOpen }), t('tool.thinking')),
            thinkingOpen ? h('div', { className: 'dsh-am-t-ioCard' },
              h('div', { className: 'dsh-am-md dsh-am-md-thinking' },
                thinkingText !== '' ? renderMarkdown(thinkingText)
                  : h('p', { className: 'dsh-am-md-p' }, t('tool.waiting')))) : null) : null,
          live !== null || !originalRunning ? h('div', { className: 'dsh-am-t-footer' },
            h('div', { className: 'dsh-am-t-actions' },
              reviewRunning ? h('button', {
                type: 'button', className: 'dsh-am-button', 'data-compact': 'true',
                disabled: actionBusy !== null, onClick: () => { void runReviewAction('cancel') },
              }, actionBusy === 'cancel' ? '…' : t('tool.cancel')) : null,
              live !== null && !running ? h('button', {
                type: 'button', className: 'dsh-am-button', 'data-compact': 'true',
                disabled: actionBusy !== null, onClick: () => { void runReviewAction('retry') },
              }, actionBusy === 'retry' ? '…' : t('tool.retrySmaller')) : null),
            !running && typeof props.inspect === 'function' ? h('button', {
              type: 'button', className: 'dsh-am-t-inspect', onClick: props.inspect,
            }, t('tool.inspect')) : null,
            !running ? h('button', {
              type: 'button', className: 'dsh-am-t-detailsToggle',
              'aria-expanded': detailsOpen, onClick: () => { setDetailsOpen(value => !value) },
            }, t('tool.details')) : null) : null,
          actionFailure !== '' ? h('p', { className: 'dsh-am-error dsh-am-t-stats', role: 'alert' },
            `${t('tool.actionFailed')} ${actionFailure}`) : null,
          !running && detailsOpen ? h(DetailsPanel, {
            sessionId: props.sessionId, callId: props.callId, reviewId: live?.reviewId, t,
          }) : null) : null)
    }

    /**
     * Resolve one session's model directory. The resolver answers only for a
     * session the Client already knows, so a session that arrives later is
     * retried instead of failing the whole catalog.
     */
    function useSessionDirectory(directories, sessionId) {
      const [directory, setDirectory] = React.useState(null)
      React.useEffect(() => {
        if (directories === null || directories === undefined || sessionId === null || sessionId === undefined) {
          setDirectory(null)
          return undefined
        }
        let active = true
        let timer = null
        let attempts = 0
        const resolve = () => {
          let next = null
          try {
            next = directories.directoryFor(sessionId)
          } catch {
            next = null
          }
          if (!active) return
          setDirectory(next)
          if (next === null && attempts < 20) {
            attempts += 1
            timer = setTimeout(resolve, 500)
          }
        }
        resolve()
        return () => {
          active = false
          if (timer !== null) clearTimeout(timer)
        }
      }, [directories, sessionId])
      return directory
    }

    function AdvisorOptions({
      sessionId,
      directories,
      locked,
      reportFailure,
      dismiss,
      t: ownerT,
      fallbackT,
      forceExpanded = false,
      hideTrigger = false,
      onOpenDialog,
      onRequestClose,
    }) {
      const t = typeof ownerT === 'function' ? ownerT : fallbackT
      const directory = useSessionDirectory(directories, sessionId)
      const idBase = React.useId()
      const [localExpanded, setLocalExpanded] = React.useState(false)
      const expanded = forceExpanded || localExpanded
      const panelRef = React.useRef(null)
      const [hostState, setHostState] = React.useState(null)
      const [draft, setDraft] = React.useState(null)
      const [draftCapabilities, setDraftCapabilities] = React.useState(null)
      const [dirty, setDirty] = React.useState(false)
      const [failure, setFailure] = React.useState(null)
      const [notice, setNotice] = React.useState('')
      const [busy, setBusy] = React.useState(null)
      const [catalog, setCatalog] = React.useState(EMPTY_CATALOG)
      const [catalogFailure, setCatalogFailure] = React.useState(null)
      const [catalogRetry, setCatalogRetry] = React.useState(0)

      const busyRef = React.useRef(false)
      const epochRef = React.useRef(0)
      const mutationRef = React.useRef(0)
      const readRef = React.useRef(0)
      const tRef = React.useRef(t)
      const reportRef = React.useRef(reportFailure)
      tRef.current = t
      reportRef.current = reportFailure
      const closeRef = React.useRef(() => {})
      closeRef.current = () => {
        if (typeof onRequestClose === 'function') onRequestClose()
        else setLocalExpanded(false)
      }

      React.useEffect(() => {
        if (!expanded) return undefined
        const previousFocus = document.activeElement
        const panel = panelRef.current
        const firstControl = panel?.querySelector('[aria-haspopup="listbox"]:not(:disabled)')
          ?? panel?.querySelector('input:not(:disabled),button:not(:disabled)')
        firstControl?.focus({ preventScroll: true })
        const onKeyDown = (event) => {
          if (event.key === 'Escape' && event.target instanceof Element
            && event.target.closest('.dsh-am-menu-list,.dsh-am-select-wrap[data-open="true"]') !== null) return
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            closeRef.current()
            return
          }
          if (event.key !== 'Tab' || panel === null || panel === undefined) return
          const controls = [...panel.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled),summary')]
            .filter(element => element.getClientRects().length > 0)
          if (controls.length === 0) return
          const first = controls[0]
          const last = controls[controls.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault(); last.focus({ preventScroll: true })
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault(); first.focus({ preventScroll: true })
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown, true)
          if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus({ preventScroll: true })
        }
      }, [expanded])

      /* A session switch invalidates every older read and write response. */
      React.useEffect(() => {
        epochRef.current += 1
        mutationRef.current += 1
        readRef.current += 1
        busyRef.current = false
        setLocalExpanded(false)
        setHostState(null)
        setDraft(null)
        setDraftCapabilities(null)
        setDirty(false)
        setFailure(null)
        setNotice('')
        setBusy(null)
      }, [sessionId])

      React.useEffect(() => {
        if (!dirty) setDraft(normalizeSelection(hostState?.selection))
      }, [hostState?.selection, dirty])

      React.useEffect(() => () => {
        epochRef.current += 1
        mutationRef.current += 1
        readRef.current += 1
        busyRef.current = false
      }, [])

      /* Observe and load exactly the per-session ModelDirectory supplied by the slot. */
      React.useEffect(() => {
        let active = true
        let unsubscribe = null
        setCatalogFailure(null)

        const update = () => {
          if (!active) return
          try {
            const snapshot = directory?.store?.getSnapshot?.()
            setCatalog(isObject(snapshot) ? snapshot : EMPTY_CATALOG)
          } catch (error) {
            setCatalog(EMPTY_CATALOG)
            setCatalogFailure(normalizeFailure({ error }, 'catalog'))
          }
        }

        update()
        try {
          const subscription = directory?.store?.subscribe?.(update)
          if (typeof subscription === 'function') unsubscribe = subscription
          else if (subscription && typeof subscription.dispose === 'function') {
            unsubscribe = () => subscription.dispose()
          }
        } catch (error) {
          setCatalogFailure(normalizeFailure({ error }, 'catalog'))
        }

        try {
          if (!directory || typeof directory.load !== 'function') {
            /* No directory yet: the catalog is still loading, not broken. */
            setCatalogFailure(null)
          } else {
            const loading = directory.load()
            if (loading && typeof loading.then === 'function') {
              loading.then(() => {
                if (active) {
                  setCatalogFailure(null)
                  update()
                }
              }).catch((error) => {
                if (active) setCatalogFailure(normalizeFailure({ error }, 'catalog'))
              })
            }
          }
        } catch (error) {
          if (active) setCatalogFailure(normalizeFailure({ error }, 'catalog'))
        }

        return () => {
          active = false
          if (unsubscribe !== null) unsubscribe()
        }
      }, [directory, catalogRetry])

      const refresh = React.useCallback(async () => {
        if (busyRef.current) return
        const epoch = epochRef.current
        const mutation = mutationRef.current
        const read = ++readRef.current
        const result = await callHost('POST', 'state', { sessionId })
        if (epochRef.current !== epoch || mutationRef.current !== mutation || readRef.current !== read) return
        if (isStateResult(result)) {
          setHostState(result)
          setFailure(null)
        } else {
          setFailure(normalizeFailure(result))
        }
      }, [sessionId])

      /* Initial state fills the collapsed row; recurring polling exists only while expanded. */
      React.useEffect(() => {
        let active = true
        const tick = () => { if (active) void refresh() }
        tick()
        if (!expanded) return () => { active = false }
        const timer = setInterval(tick, 2000)
        return () => {
          active = false
          clearInterval(timer)
        }
      }, [expanded, refresh])

      const runMutation = async (action, patch, successNotice) => {
        if (busyRef.current || locked) return
        busyRef.current = true
        setBusy(action)
        setFailure(null)
        setNotice('')
        const epoch = epochRef.current
        const mutation = ++mutationRef.current
        const body = action === 'select'
          ? { sessionId, patch }
          : action === 'default' ? { sessionId, selection } : { sessionId }
        const result = await callHost('POST', action, body)
        if (epochRef.current !== epoch || mutationRef.current !== mutation) return
        busyRef.current = false
        setBusy(null)
        if (isStateResult(result)) {
          setHostState(result)
          if (action === 'select') {
            setDraft(normalizeSelection(result.selection))
            setDirty(false)
            closeRef.current()
          }
          setFailure(null)
          setNotice(successNotice)
          return
        }
        const nextFailure = normalizeFailure(result)
        setFailure(nextFailure)
        report(reportRef.current, messageFor(nextFailure, tRef.current))
      }

      const selection = normalizeSelection(draft ?? hostState?.selection)
      const hasAdvisor = selection.provider !== '' && selection.model !== ''
      const selectedEntry = hasAdvisor ? findModel(catalog, selection.provider, selection.model) : null
      const selectedName = selectedEntry?.model?.name || selection.model
      const groups = catalogGroups(catalog)
      const disabled = locked === true || busy !== null
      const hostCapabilities = isObject(hostState?.capabilities) ? hostState.capabilities : {}
      const contextMatchesDraft = hostState?.selection?.provider === selection.provider
        && hostState?.selection?.model === selection.model
      const capabilities = draftCapabilities?.provider === selection.provider && draftCapabilities?.model === selection.model
        ? draftCapabilities.value
        : contextMatchesDraft ? hostCapabilities : {}
      const contextLimit = typeof capabilities.contextWindow === 'number'
        && Number.isFinite(capabilities.contextWindow) && capabilities.contextWindow > 0
        ? capabilities.contextWindow : null
      const reasoning = selectedEntry?.model?.reasoning ?? (isObject(capabilities.reasoning) ? capabilities.reasoning : null)
      const efforts = reasoning !== null && Array.isArray(reasoning.efforts)
        ? reasoning.efforts.filter(effort => isObject(effort) && typeof effort.id === 'string')
        : []
      const defaultEffort = reasoning?.defaultEffort
      const defaultEffortName = efforts.find(effort => effort.id === defaultEffort)?.name
      const selectedEffortMissing = selection.reasoningEffort !== ''
        && !efforts.some(effort => effort.id === selection.reasoningEffort)
      const currentModelValue = hasAdvisor ? modelValue(selection.provider, selection.model) : ''
      const status = isObject(hostState?.status) ? hostState.status : null
      const modelId = `${idBase}-model`
      const effortId = `${idBase}-effort`
      const modeId = `${idBase}-mode`
      const stepsId = `${idBase}-steps`
      const panelId = `${idBase}-panel`

      const updateDraft = patch => {
        setDraft({ ...selection, ...patch })
        setDirty(true)
        setFailure(null)
        setNotice('')
      }

      const changeModel = (value) => {
        if (value === '') {
          updateDraft({ provider: '', model: '', reasoningEffort: '' })
          return
        }
        const next = parseModelValue(value)
        if (next === null) {
          setFailure({ code: 'malformed', detail: '' })
          return
        }
        /* A model switch must never carry over the previous model's options. */
        updateDraft({
          provider: next.provider,
          model: next.model,
          reasoningEffort: '',
        })
      }

      const selectedEffort = selection.reasoningEffort || defaultEffort || ''
      const selectedEffortName = efforts.find(effort => effort.id === selectedEffort)?.name ?? selectedEffort
      const summary = hasAdvisor
        ? `${selectedName}${selectedEffortName === '' ? '' : ` · ${selectedEffortName}`}`
        : t('row.select')

      React.useEffect(() => {
        let active = true
        setDraftCapabilities(null)
        if (!hasAdvisor) return () => { active = false }
        const provider = selection.provider
        const model = selection.model
        void callHost('POST', 'capabilities', { sessionId, provider, model }).then(result => {
          if (!active) return
          if (result?.ok === true && isObject(result.capabilities)) {
            setDraftCapabilities({ provider, model, value: result.capabilities })
          } else {
            setFailure(normalizeFailure(result))
          }
        })
        return () => { active = false }
      }, [sessionId, selection.provider, selection.model, hasAdvisor])

      const catalogMessages = []
      if ((catalog.status === 'loading' || catalog.status === 'idle') && groups.length === 0) {
        catalogMessages.push(h('p', { key: 'loading', className: 'dsh-am-note', role: 'status' }, t('catalog.loading')))
      } else if (groups.length === 0 && catalogFailure === null) {
        catalogMessages.push(h('p', { key: 'empty', className: 'dsh-am-note' }, t('catalog.empty')))
      }
      if (catalogFailure !== null) {
        catalogMessages.push(h('div', { key: 'error', className: 'dsh-am-catalog-error' },
          h('p', { className: 'dsh-am-error', role: 'alert' }, messageFor(catalogFailure, t)),
          h('button', {
            type: 'button',
            className: 'dsh-am-button',
            'data-compact': 'true',
            onClick: () => { setCatalogRetry(value => value + 1) },
          }, t('action.retryCatalog'))))
      }
      const providerFailures = Array.isArray(catalog.failures) ? catalog.failures : []
      for (const [index, providerFailure] of providerFailures.entries()) {
        if (!isObject(providerFailure)) continue
        const name = typeof providerFailure.name === 'string' ? providerFailure.name : String(providerFailure.id ?? index)
        const message = typeof providerFailure.message === 'string' ? providerFailure.message : t('error.catalog')
        catalogMessages.push(h('div', { key: `provider-${index}`, className: 'dsh-am-catalog-error' },
          h('p', { className: 'dsh-am-error', role: 'alert' }, t('catalog.providerFailure', { name, message })),
          h('button', {
            type: 'button', className: 'dsh-am-button', 'data-compact': 'true',
            onClick: () => { setCatalogRetry(value => value + 1) },
          }, t('action.retryCatalog'))))
      }

      const modelOptions = [{ value: '', label: t('model.none') }]
      for (const group of groups) {
        const section = typeof group.name === 'string' ? group.name : String(group.id)
        for (const model of group.models.filter(isObject)) {
          modelOptions.push({
            value: modelValue(String(group.id), String(model.id)),
            label: typeof model.name === 'string' ? model.name : String(model.id),
            section,
          })
        }
      }
      if (hasAdvisor && selectedEntry === null) {
        modelOptions.push({
          value: currentModelValue,
          label: `${selection.provider} / ${selection.model}`,
          section: t('model.unavailable'),
        })
      }
      const effortOptions = [{
        value: '',
        label: defaultEffortName ? t('effort.defaultNamed', { name: defaultEffortName }) : t('effort.default'),
      }]
      if (selectedEffortMissing) {
        effortOptions.push({ value: selection.reasoningEffort, label: selection.reasoningEffort })
      }
      effortOptions.push(...efforts.map(effort => ({
        value: effort.id,
        label: typeof effort.name === 'string' ? effort.name : effort.id,
      })))
      const modeOptions = [
        { value: 'on-demand', label: t('mode.onDemand') },
        { value: 'proactive', label: t('mode.proactive') },
        { value: 'hybrid', label: t('mode.hybrid') },
      ]

      return h('div', { className: 'dsh-am-root', 'data-advisor-mode': 'true' },
        h('style', null, STYLES),
        hideTrigger ? null : h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'dsh-am-trigger',
          'aria-expanded': expanded,
          'aria-haspopup': 'dialog',
          'aria-controls': panelId,
          onClick: () => {
            if (typeof onOpenDialog === 'function') {
              onOpenDialog(sessionId)
              if (typeof dismiss === 'function') dismiss()
            } else {
              setLocalExpanded(value => !value)
            }
          },
        },
        h('span', { className: 'dsh-am-label' }, t('row.label')),
        h('span', { className: 'dsh-am-summary' }, summary),
        h(Chevron, { expanded })),
        expanded ? h('div', {
          className: 'dsh-am-backdrop',
          onMouseDown: event => {
            if (event.target === event.currentTarget) closeRef.current()
          },
        }, h('section', {
          ref: panelRef,
          id: panelId,
          className: 'dsh-am-panel dsh-am-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          onKeyDown: event => {
            if ((event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement)
              && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) event.stopPropagation()
          },
        },
        h('div', { className: 'dsh-am-dialog-header' },
          h('div', { className: 'dsh-am-heading' },
            h('h2', { className: 'dsh-am-title' }, t('panel.title')),
            h('p', { className: 'dsh-am-hint' }, t('panel.hint'))),
          h('button', {
            type: 'button', className: 'dsh-am-close', title: t('action.close'),
            'aria-label': t('action.close'), onClick: () => { closeRef.current() },
          }, h('span', { 'aria-hidden': 'true' }, '×'))),
        failure !== null ? h('p', { className: 'dsh-am-error', role: 'alert' }, messageFor(failure, t)) : null,
        hostState?.isHome === true ? h('p', { className: 'dsh-am-note' }, t('home.notice')) : null,
        typeof hostState?.configurationError === 'string' && hostState.configurationError !== ''
          ? h('p', { className: 'dsh-am-error', role: 'alert' },
            t('error.configuration', { message: hostState.configurationError })) : null,
        h('div', { className: 'dsh-am-fields' },
          h('label', { className: 'dsh-am-field-label', htmlFor: modelId }, t('field.model')),
          h(SelectMenu, {
            id: modelId,
            value: currentModelValue,
            options: modelOptions,
            disabled: disabled || hostState === null,
            placeholder: t('row.select'),
            searchPlaceholder: t('menu.search'),
            emptyLabel: t('menu.noResults'),
            onChange: changeModel,
          }),

          hasAdvisor ? h(React.Fragment, null,
            h('label', { className: 'dsh-am-field-label', htmlFor: effortId }, t('field.effort')),
            h(SelectMenu, {
              id: effortId,
              value: selection.reasoningEffort,
              options: effortOptions,
              disabled: disabled || reasoning === null,
              placeholder: defaultEffortName
                ? t('effort.defaultNamed', { name: defaultEffortName })
                : t('effort.default'),
              placement: 'up',
              onChange: value => { updateDraft({ reasoningEffort: value }) },
            })) : null,

          hasAdvisor ? h(React.Fragment, null,
            h('span', { className: 'dsh-am-field-label' }, t('field.context')),
            h('div', { className: 'dsh-am-readonly' },
              contextLimit === null ? t('context.follows') : formatContextWindow(contextLimit))) : null,

          h('label', { className: 'dsh-am-field-label', htmlFor: modeId }, t('field.mode')),
          h(SelectMenu, {
            id: modeId,
            value: selection.mode,
            options: modeOptions,
            disabled: disabled || !hasAdvisor,
            placement: 'up',
            onChange: value => { updateDraft({ mode: value }) },
          }),

          hasAdvisor && (selection.mode === 'proactive' || selection.mode === 'hybrid') ? h(React.Fragment, null,
            h('label', { className: 'dsh-am-field-label', htmlFor: stepsId }, t('field.reviewEvery')),
            h(StepCount, {
              id: stepsId,
              value: selection.reviewEverySteps,
              disabled,
              onInvalid: () => { setFailure({ code: 'steps', detail: '' }) },
              onCommit: value => { updateDraft({ reviewEverySteps: value }) },
            })) : null),
        catalogMessages,
        h('div', { className: 'dsh-am-actions' },
          h('button', {
            type: 'button',
            className: 'dsh-am-button',
            disabled: disabled || hostState === null,
            onClick: () => {
              setDraft(normalizeSelection(hostState.defaults))
              setDirty(true)
              setFailure(null)
              setNotice('')
            },
          }, t('action.reset')),
          h('button', {
            type: 'button',
            className: 'dsh-am-button',
            disabled: disabled || hostState === null,
            onClick: () => { void runMutation('default', undefined, 'notice.default') },
          }, t('action.saveDefault')),
          h('button', {
            type: 'button',
            className: 'dsh-am-button',
            'data-primary': 'true',
            disabled: disabled || hostState === null || !dirty,
            onClick: () => { void runMutation('select', selection, 'notice.select') },
          }, t('action.save'))),
        dirty ? h('p', { className: 'dsh-am-note', role: 'status' }, t('state.unsaved')) : null,
        busy !== null ? h('p', { className: 'dsh-am-note', role: 'status' }, t(`busy.${busy}`)) : null,
        notice !== '' ? h('p', { className: 'dsh-am-notice', role: 'status' }, t(notice)) : null,
        h(StatusView, { status, effectiveLimits: hostState?.effectiveLimits, t }))) : null)
    }

    function AdvisorDialogHost({ store, directories, fallbackT }) {
      const request = useStore(store)
      if (request === null) return null
      return h(AdvisorOptions, {
        key: request.sessionId,
        sessionId: request.sessionId,
        directories,
        fallbackT,
        forceExpanded: true,
        hideTrigger: true,
        onRequestClose: () => { store.set(null) },
      })
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const fallbackT = ctx.locale.bind(NS)
        const dialogStore = createStore()
        ctx.effect(() => () => { dialogStore.set(null) }, 'advisor-mode: dialog store')
        const LocalizedAdvisorOptions = props => h(AdvisorOptions, { ...props, fallbackT })
        const LocalizedAdvisorToolRow = props => h(AdvisorToolRow, { ...props, fallbackT })
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'advisor-mode: dictionaries')
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview', key: 'advisor', locale: NS,
          inject: (sessionId) => ({ sessionId }),
        }, LocalizedAdvisorToolRow))
        /*
         * The model directory service exists only once the Client is connected
         * to the Host, so it must be waited for instead of read once here: on
         * a cold start the read returns nothing and the catalog never loads.
         */
        ctx.inject(['slots', 'modelDirectories'], (scope) => {
          const directories = scope.modelDirectories
          scope.slots.inject('shell.overlay', () => scope.slots.register({
            name: 'shell.overlay', id: 'advisor-mode.dialog', locale: NS,
          }, () => h(AdvisorDialogHost, { store: dialogStore, directories, fallbackT })))
          scope.slots.inject('conversation.input.model.options', () => scope.slots.register({
            name: 'conversation.input.model.options',
            id: 'advisor-mode',
            order: 20,
            locale: NS,
            inject: (sessionId) => ({
              sessionId,
              directories,
              onOpenDialog: (id) => { dialogStore.set({ sessionId: id }) },
            }),
          }, LocalizedAdvisorOptions))
        })
      },
    }
  },
})
