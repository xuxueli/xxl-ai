/*
 * 浏览器 Agent 动作脚本：生成在 webview 页面上下文执行的注入脚本。
 *   - 参数统一 JSON 序列化后内联，避免字符串拼接注入；
 *   - 快照脚本维护元素 ref 映射，供点击 / 填写复用；
 *   - 支持开放 Shadow DOM 与同源 iframe 遍历（坐标换算到顶层视口）。
 *
 * @author xuxueli 2026-10-25
 */

import type { BrowserFillField, BrowserModifier, BrowserTarget } from '@modules/toolPanel/browser/shared'

/* 页面内共享 DOM 定位工具：注入到各动作脚本开头 */
const DOM_UTILS = `
    const __roots = (root, out = []) => {
      if (!root || out.includes(root)) return out;
      out.push(root);
      let nodes = [];
      try { nodes = Array.from(root.querySelectorAll('*')); } catch { nodes = []; }
      for (const node of nodes) {
        if (node.shadowRoot) __roots(node.shadowRoot, out);
        if (node.tagName === 'IFRAME' || node.tagName === 'FRAME') {
          try {
            const doc = node.contentDocument;
            if (doc) __roots(doc, out);
          } catch {}
        }
      }
      return out;
    };
    const __query = (selector) => {
      if (!selector) return null;
      for (const root of __roots(document)) {
        try { const el = root.querySelector(selector); if (el) return el; } catch {}
      }
      return null;
    };
    const __queryAll = (selector) => {
      const out = [];
      const seen = new Set();
      for (const root of __roots(document)) {
        let list = [];
        try { list = Array.from(root.querySelectorAll(selector)); } catch { list = []; }
        for (const el of list) {
          if (!seen.has(el)) { seen.add(el); out.push(el); }
        }
      }
      return out;
    };
    const __refEl = (ref) => {
      if (!ref) return null;
      const store = window.__deskAgentSnapshot;
      const el = store && store.refs ? store.refs.get(ref) : null;
      return el && el.isConnected !== false ? el : null;
    };
    const __localRect = (el) => {
      const rect = el.getBoundingClientRect();
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    };
    const __topRect = (el) => {
      const rect = el.getBoundingClientRect();
      let left = rect.left;
      let top = rect.top;
      try {
        const doc = el.ownerDocument;
        let win = doc && doc.defaultView;
        while (win && win !== window) {
          const frame = win.frameElement;
          if (!frame) break;
          const fr = frame.getBoundingClientRect();
          left += fr.left;
          top += fr.top;
          const parentDoc = frame.ownerDocument;
          win = parentDoc && parentDoc.defaultView;
        }
      } catch {}
      return { left, top, width: rect.width, height: rect.height };
    };
    const __activeEl = () => {
      let el = document.activeElement;
      while (el && (el.tagName === 'IFRAME' || el.tagName === 'FRAME')) {
        try {
          const inner = el.contentDocument && el.contentDocument.activeElement;
          if (!inner || inner === el) break;
          el = inner;
        } catch { break; }
      }
      return el;
    };
    const __pageText = () => {
      let text = (document.body && document.body.innerText) || '';
      for (const root of __roots(document)) {
        if (root !== document && root.nodeType === 9) {
          const body = root.body;
          if (body && body.innerText) text += '\\n' + body.innerText;
        }
      }
      return text;
    };
  `

/* 修饰键列表 → 事件布尔字段 */
function modifierInit(modifiers: BrowserModifier[] | undefined): string {
  const mods = JSON.stringify(modifiers ?? [])
  return `ctrlKey: ${mods}.indexOf('control') >= 0, shiftKey: ${mods}.indexOf('shift') >= 0, altKey: ${mods}.indexOf('alt') >= 0, metaKey: ${mods}.indexOf('meta') >= 0`
}

/* 读取正文 */
export function buildReadScript(selector?: string): string {
  const selectorValue = selector ? JSON.stringify(selector) : 'null'
  return `(() => {
    ${DOM_UTILS}
    const selector = ${selectorValue};
    const root = selector ? __query(selector) : (document.body || document.documentElement);
    if (!root) {
      return { title: document.title, url: location.href, missing: true };
    }
    const text = selector ? (root.innerText || root.textContent || '') : __pageText();
    return { title: document.title, url: location.href, text };
  })()`
}

/* 页面快照：可交互元素 + 稳定 ref（含开放 Shadow DOM 与同源 iframe） */
export function buildSnapshotScript(maxNodes: number): string {
  return `(() => {
    ${DOM_UTILS}
    const MAX = ${maxNodes};
    const visible = (el) => {
      const rect = el.getBoundingClientRect();
      const doc = el.ownerDocument;
      const win = doc && doc.defaultView;
      if (!win) return false;
      const style = win.getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0;
    };
    const roleOf = (el) => {
      const explicit = el.getAttribute('role');
      if (explicit) return explicit;
      const tag = el.tagName.toLowerCase();
      if (tag === 'a') return 'link';
      if (tag === 'button') return 'button';
      if (tag === 'select') return 'combobox';
      if (tag === 'textarea') return 'textbox';
      if (tag === 'input') {
        const type = (el.getAttribute('type') || 'text').toLowerCase();
        if (type === 'checkbox') return 'checkbox';
        if (type === 'radio') return 'radio';
        if (type === 'submit' || type === 'button') return 'button';
        if (type === 'file') return 'file';
        return 'textbox';
      }
      return tag;
    };
    const nameOf = (el) => {
      const label = el.labels && el.labels[0] ? el.labels[0].innerText : '';
      const value = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt') || el.getAttribute('placeholder') || label || el.innerText || el.value || '';
      return String(value).replace(/\\s+/g, ' ').trim().slice(0, 120);
    };
    const store = window.__deskAgentSnapshot || (window.__deskAgentSnapshot = { refs: new Map(), byEl: new WeakMap(), seq: 0 });
    const nodes = [];
    let total = 0;
    const selector = 'a[href],button,input,textarea,select,[role="button"],[role="link"],[role="checkbox"],[role="radio"],[role="tab"],[role="menuitem"],[contenteditable="true"],[onclick]';
    for (const el of __queryAll(selector)) {
      if (!visible(el)) continue;
      total += 1;
      if (nodes.length >= MAX) continue;
      let ref = store.byEl.get(el);
      if (!ref) {
        ref = 'e' + (++store.seq);
        store.byEl.set(el, ref);
        store.refs.set(ref, el);
      }
      const tag = el.tagName.toLowerCase();
      nodes.push({
        ref,
        role: roleOf(el),
        name: nameOf(el),
        value: tag === 'input' || tag === 'textarea' || tag === 'select' ? String(el.value ?? '') : undefined,
        disabled: Boolean(el.disabled) || el.getAttribute('aria-disabled') === 'true',
        checked: tag === 'input' && (el.type === 'checkbox' || el.type === 'radio') ? Boolean(el.checked) : undefined,
        href: tag === 'a' ? String(el.href || '') : undefined
      });
    }
    return { title: document.title, url: location.href, nodes, totalNodes: total };
  })()`
}

/* 点击元素：ref 优先，selector 兜底；支持右键、多次点击与修饰键 */
export function buildClickScript(input: {
  ref?: string
  selector?: string
  button: 'left' | 'right'
  count: number
  modifiers?: BrowserModifier[]
}): string {
  const ref = input.ref ? JSON.stringify(input.ref) : 'null'
  const selector = input.selector ? JSON.stringify(input.selector) : 'null'
  const mods = modifierInit(input.modifiers)
  const hasModifiers = (input.modifiers ?? []).length > 0
  return `(() => {
    ${DOM_UTILS}
    const ref = ${ref};
    const selector = ${selector};
    const el = __refEl(ref) || __query(selector);
    if (!el) return { ok: false, error: 'missing' };
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
    const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: ${input.button === 'right' ? 2 : 0}, ${mods} };
    for (let i = 0; i < ${input.count}; i += 1) {
      if ('${input.button}' === 'right') {
        el.dispatchEvent(new win.MouseEvent('contextmenu', init));
      } else if (${hasModifiers}) {
        el.dispatchEvent(new win.MouseEvent('click', init));
      } else if (typeof el.click === 'function') {
        el.click();
      } else {
        el.dispatchEvent(new win.MouseEvent('click', init));
      }
    }
    return { ok: true };
  })()`
}

/* 填写表单：文本 / 下拉 / 复选 / contenteditable，可选提交 */
export function buildFillScript(fields: BrowserFillField[], submit: boolean): string {
  const fieldsValue = JSON.stringify(fields)
  return `(() => {
    ${DOM_UTILS}
    const fields = ${fieldsValue};
    const missing = [];
    const forms = new Set();
    let filled = 0;
    const fire = (el) => {
      const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
      el.dispatchEvent(new win.Event('input', { bubbles: true }));
      el.dispatchEvent(new win.Event('change', { bubbles: true }));
    };
    for (const field of fields) {
      const el = __refEl(field.ref) || __query(field.selector);
      if (!el) {
        missing.push(field.ref || field.selector || '?');
        continue;
      }
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const tag = el.tagName.toLowerCase();
      const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
      if (tag === 'select') {
        const wanted = String(field.value ?? '');
        const option = Array.from(el.options).find(
          (item) => item.value === wanted || (item.textContent || '').trim() === wanted
        );
        if (!option) {
          missing.push(field.ref || field.selector || wanted || '?');
          continue;
        }
        el.value = option.value;
        fire(el);
      } else if (tag === 'input' && (el.type === 'checkbox' || el.type === 'radio')) {
        el.checked = field.checked === undefined ? true : Boolean(field.checked);
        fire(el);
      } else if (el.isContentEditable) {
        el.textContent = String(field.value ?? '');
        fire(el);
      } else if (tag === 'input' || tag === 'textarea') {
        const proto = tag === 'textarea' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(el, String(field.value ?? ''));
        else el.value = String(field.value ?? '');
        fire(el);
      } else {
        el.textContent = String(field.value ?? '');
        fire(el);
      }
      filled += 1;
      const form = el.closest && el.closest('form');
      if (form) forms.add(form);
    }
    if (${submit}) {
      let submitted = false;
      for (const form of forms) {
        if (typeof form.requestSubmit === 'function') {
          form.requestSubmit();
          submitted = true;
        }
      }
      if (!submitted && forms.size === 0) return { ok: false, filled, missing, error: 'form-missing' };
    }
    return { ok: true, filled, missing };
  })()`
}

/*
 * 等待页面条件：选择器 / 文本（URL 由渲染层轮询标签页地址，避免整页跳转销毁脚本上下文）
 */
export function buildProbeScript(input: { selector?: string; text?: string }): string {
  const selector = input.selector ? JSON.stringify(input.selector) : 'null'
  const text = input.text ? JSON.stringify(input.text) : 'null'
  return `(() => {
    ${DOM_UTILS}
    const selector = ${selector};
    const text = ${text};
    const matched =
      (selector && __query(selector)) ||
      (text && __pageText().includes(text));
    return { matched: Boolean(matched), title: document.title, url: location.href };
  })()`
}

/* 定位元素并返回顶层视口坐标：供真实鼠标 / 键盘输入使用 */
export function buildTargetScript(input: {
  ref?: string
  selector?: string
  focus?: boolean
  scroll?: boolean
}): string {
  const ref = input.ref ? JSON.stringify(input.ref) : 'null'
  const selector = input.selector ? JSON.stringify(input.selector) : 'null'
  const focus = input.focus === true
  const scroll = input.scroll !== false
  return `(() => {
    ${DOM_UTILS}
    const ref = ${ref};
    const selector = ${selector};
    /* 仅按键场景允许回落到当前焦点；点击等显式定位场景缺目标时必须报错 */
    const el = ref
      ? __refEl(ref)
      : selector
        ? __query(selector)
        : ${focus} ? __activeEl() : null;
    if (!el) return { ok: false, error: 'missing' };
    if (${scroll}) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    if (${focus} && typeof el.focus === 'function') el.focus();
    const rect = __topRect(el);
    /* 可读目标名：优先无障碍名称，其次可见文本 / 值 / 占位，供动作可视化展示 */
    const name = String(
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      (el.innerText || '') ||
      el.value ||
      el.getAttribute('placeholder') ||
      ''
    ).replace(/\\s+/g, ' ').trim().slice(0, 40);
    return {
      ok: true,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      width: rect.width,
      height: rect.height,
      name
    };
  })()`
}

/* 按键：向目标元素或当前焦点发送键盘事件（真实输入不可用时的降级） */
export function buildPressScript(input: {
  key: string
  ref?: string
  selector?: string
  modifiers?: BrowserModifier[]
}): string {
  const key = JSON.stringify(input.key)
  const ref = input.ref ? JSON.stringify(input.ref) : 'null'
  const selector = input.selector ? JSON.stringify(input.selector) : 'null'
  const mods = modifierInit(input.modifiers)
  return `(() => {
    ${DOM_UTILS}
    const key = ${key};
    const ref = ${ref};
    const selector = ${selector};
    const el = __refEl(ref) || __query(selector) || __activeEl();
    if (!el) return { ok: false, error: 'missing' };
    if (typeof el.focus === 'function') el.focus();
    const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
    const init = { key, code: key, bubbles: true, cancelable: true, view: win, ${mods} };
    el.dispatchEvent(new win.KeyboardEvent('keydown', init));
    el.dispatchEvent(new win.KeyboardEvent('keypress', init));
    el.dispatchEvent(new win.KeyboardEvent('keyup', init));
    return { ok: true, active: el.tagName ? el.tagName.toLowerCase() : '' };
  })()`
}

/* 滚动：提供 ref / selector 时滚动到元素；否则按方向滚动页面 */
export function buildScrollScript(input: {
  direction?: 'up' | 'down' | 'top' | 'bottom'
  amount?: number
  ref?: string
  selector?: string
}): string {
  const direction = JSON.stringify(input.direction ?? 'down')
  const amount = Number.isFinite(input.amount) ? Number(input.amount) : 0
  const ref = input.ref ? JSON.stringify(input.ref) : 'null'
  const selector = input.selector ? JSON.stringify(input.selector) : 'null'
  return `(() => {
    ${DOM_UTILS}
    const ref = ${ref};
    const selector = ${selector};
    if (ref || selector) {
      const el = __refEl(ref) || __query(selector);
      if (!el) return { ok: false, error: 'missing' };
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
      return { ok: true, target: true, scrollY: Math.round(window.scrollY) };
    }
    const direction = ${direction};
    const amount = ${amount} > 0 ? ${amount} : Math.round(window.innerHeight * 0.8);
    if (direction === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (direction === 'bottom') {
      window.scrollTo({ top: document.body ? document.body.scrollHeight : document.documentElement.scrollHeight, behavior: 'smooth' });
    } else {
      window.scrollBy({ top: direction === 'up' ? -amount : amount, behavior: 'smooth' });
    }
    return { ok: true, scrollY: Math.round(window.scrollY) };
  })()`
}

/* 坐标点击：按视口坐标定位元素并派发点击（真实输入不可用时的降级） */
export function buildCoordinateClickScript(input: {
  x: number
  y: number
  button: 'left' | 'right'
  count: number
  modifiers?: BrowserModifier[]
}): string {
  const x = Math.round(input.x)
  const y = Math.round(input.y)
  const mods = modifierInit(input.modifiers)
  return `(() => {
    const el = document.elementFromPoint(${x}, ${y});
    if (!el) return { ok: false, error: 'missing' };
    const init = { bubbles: true, cancelable: true, clientX: ${x}, clientY: ${y}, button: ${input.button === 'right' ? 2 : 0}, ${mods} };
    for (let i = 0; i < ${input.count}; i += 1) {
      if ('${input.button}' === 'right') {
        el.dispatchEvent(new MouseEvent('contextmenu', init));
      } else {
        el.dispatchEvent(new MouseEvent('click', init));
      }
    }
    return { ok: true };
  })()`
}

/* 悬停降级：真实指针不可用时，在页面内合成悬停事件，让 hover 效果仍能触发 */
export function buildMoveScript(input: {
  x?: number
  y?: number
  ref?: string
  selector?: string
}): string {
  const fallbackX = Number.isFinite(input.x) ? Math.round(Number(input.x)) : 0
  const fallbackY = Number.isFinite(input.y) ? Math.round(Number(input.y)) : 0
  const ref = input.ref ? JSON.stringify(input.ref) : 'null'
  const selector = input.selector ? JSON.stringify(input.selector) : 'null'
  return `(() => {
    ${DOM_UTILS}
    const ref = ${ref};
    const selector = ${selector};
    let el = ref || selector ? (__refEl(ref) || __query(selector)) : null;
    let x = ${fallbackX};
    let y = ${fallbackY};
    if (el) {
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = __localRect(el);
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    } else {
      el = document.elementFromPoint(x, y);
    }
    if (!el) return { ok: false, error: 'missing' };
    const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
    const init = { bubbles: true, cancelable: true, clientX: x, clientY: y };
    el.dispatchEvent(new win.MouseEvent('mouseover', init));
    el.dispatchEvent(new win.MouseEvent('mouseenter', { ...init, bubbles: false }));
    el.dispatchEvent(new win.MouseEvent('mousemove', init));
    return { ok: true };
  })()`
}

/* 拖拽：坐标或元素中心之间的鼠标拖动（真实输入不可用时的降级） */
export function buildDragScript(input: { from: BrowserTarget; to: BrowserTarget }): string {
  const from = JSON.stringify(input.from)
  const to = JSON.stringify(input.to)
  return `(() => {
    ${DOM_UTILS}
    const resolvePoint = (target) => {
      if (typeof target.x === 'number' && typeof target.y === 'number') {
        const el = document.elementFromPoint(target.x, target.y);
        return { x: target.x, y: target.y, el };
      }
      const el = __refEl(target.ref) || __query(target.selector);
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = __localRect(el);
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, el };
    };
    const from = resolvePoint(${from});
    const to = resolvePoint(${to});
    if (!from || !to) return { ok: false, error: 'missing' };
    const src = from.el || document.body;
    const dst = to.el || document.body;
    const win = (src.ownerDocument && src.ownerDocument.defaultView) || window;
    const fire = (target, type, x, y, buttons) => {
      target.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, view: win, clientX: x, clientY: y, button: 0, buttons }));
    };
    fire(src, 'mousedown', from.x, from.y, 1);
    for (let i = 1; i <= 8; i += 1) {
      fire(src, 'mousemove', from.x + (to.x - from.x) * i / 8, from.y + (to.y - from.y) * i / 8, 1);
    }
    fire(dst, 'mouseup', to.x, to.y, 0);
    return { ok: true };
  })()`
}

/* 清空目标输入：内容可编辑与表单控件分别处理，并派发 input / change */
export function buildClearScript(input: { ref?: string; selector?: string }): string {
  const ref = input.ref ? JSON.stringify(input.ref) : 'null'
  const selector = input.selector ? JSON.stringify(input.selector) : 'null'
  return `(() => {
    ${DOM_UTILS}
    const ref = ${ref};
    const selector = ${selector};
    const el = __refEl(ref) || __query(selector) || __activeEl();
    if (!el) return { ok: false };
    if (el.isContentEditable) {
      el.textContent = '';
    } else {
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
      const proto = tag === 'textarea' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, '');
      else el.value = '';
    }
    const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
    el.dispatchEvent(new win.Event('input', { bubbles: true }));
    el.dispatchEvent(new win.Event('change', { bubbles: true }));
    return { ok: true };
  })()`
}

/* 文本插入降级：真实键盘不可用时，直接追加文本并派发 input / change */
export function buildTypeScript(input: {
  ref?: string
  selector?: string
  text: string
  clear?: boolean
}): string {
  const ref = input.ref ? JSON.stringify(input.ref) : 'null'
  const selector = input.selector ? JSON.stringify(input.selector) : 'null'
  const text = JSON.stringify(input.text)
  return `(() => {
    ${DOM_UTILS}
    const ref = ${ref};
    const selector = ${selector};
    const el = __refEl(ref) || __query(selector) || __activeEl();
    if (!el) return { ok: false, error: 'missing' };
    const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
    const text = ${text};
    const base = ${input.clear === true} ? '' : (el.isContentEditable ? (el.textContent || '') : String(el.value || ''));
    const next = base + text;
    if (el.isContentEditable) {
      el.textContent = next;
    } else {
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      const proto = tag === 'textarea' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, next);
      else el.value = next;
    }
    el.dispatchEvent(new win.Event('input', { bubbles: true }));
    el.dispatchEvent(new win.Event('change', { bubbles: true }));
    return { ok: true, value: next };
  })()`
}

/* 原生对话框拦截：记录 alert / confirm / prompt，并按策略自动应答（默认取消） */
export function buildDialogHookScript(): string {
  return `(() => {
    if (window.__deskAgentDialogHooked) return;
    window.__deskAgentDialogHooked = true;
    window.__deskAgentDialogs = [];
    const record = (entry) => {
      const list = window.__deskAgentDialogs || (window.__deskAgentDialogs = []);
      list.push(Object.assign({ at: Date.now() }, entry));
      if (list.length > 20) list.splice(0, list.length - 20);
    };
    const takePolicy = () => {
      const policy = window.__deskAgentDialogPolicy;
      window.__deskAgentDialogPolicy = null;
      return policy && policy.action ? policy : { action: 'dismiss' };
    };
    window.alert = (message) => {
      record({ type: 'alert', message: String(message ?? ''), response: 'accept' });
    };
    window.confirm = (message) => {
      const policy = takePolicy();
      const accept = policy.action === 'accept';
      record({ type: 'confirm', message: String(message ?? ''), response: accept ? 'accept' : 'dismiss' });
      return accept;
    };
    window.prompt = (message, defaultValue) => {
      const policy = takePolicy();
      const accept = policy.action === 'accept';
      const value = accept ? String(policy.promptText ?? defaultValue ?? '') : undefined;
      record({ type: 'prompt', message: String(message ?? ''), response: accept ? 'accept' : 'dismiss', value });
      return accept ? value : null;
    };
  })()`
}

/* 对话框工具：list 读取记录；accept / dismiss 设置下一次应答策略 */
export function buildDialogScript(action: 'list' | 'accept' | 'dismiss', promptText?: string): string {
  if (action === 'list') {
    return `(() => ({ dialogs: window.__deskAgentDialogs || [] }))()`
  }
  return `(() => {
    window.__deskAgentDialogPolicy = {
      action: ${JSON.stringify(action === 'accept' ? 'accept' : 'dismiss')},
      promptText: ${JSON.stringify(promptText ?? '')}
    };
    return { dialogs: window.__deskAgentDialogs || [] };
  })()`
}
