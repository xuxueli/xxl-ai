/*
 * 浏览器 Agent 动作脚本：生成在 webview 页面上下文执行的注入脚本。
 *   - 参数统一 JSON 序列化后内联，避免字符串拼接注入；
 *   - 快照为语义树（角色 / 名称 / 状态 / 层级 / 可见性与遮挡标记），并维护稳定 ref 与变化 diff；
 *   - 支持开放 Shadow DOM 与同源 iframe 遍历（坐标换算到顶层视口），单次组合树遍历；
 *   - 页面活动探针（DOM 静默 + 网络请求计数）供渲染层事件化等待使用。
 *
 * @author xuxueli 2026-10-25
 */

import type { BrowserFillField, BrowserModifier, BrowserTarget } from '@modules/toolPanel/browser/shared'

/* 页面内共享 DOM 定位与语义工具：注入到各动作脚本开头 */
const DOM_UTILS = `
    const __norm = (value) => String(value == null ? '' : value).replace(/\\s+/g, ' ').trim();
    const __eachElement = (root, visit) => {
      if (!root) return;
      const doc = root.ownerDocument || root;
      let walker;
      try { walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT); } catch { return; }
      let node = walker.nextNode();
      while (node) {
        visit(node);
        if (node.shadowRoot) __eachElement(node.shadowRoot, visit);
        if (node.tagName === 'IFRAME' || node.tagName === 'FRAME') {
          try {
            const child = node.contentDocument;
            if (child) __eachElement(child, visit);
          } catch {}
        }
        node = walker.nextNode();
      }
    };
    const __query = (selector) => {
      if (!selector) return null;
      try { const direct = document.querySelector(selector); if (direct) return direct; } catch { return null; }
      let found = null;
      __eachElement(document, (el) => {
        if (found) return;
        try { if (el.matches && el.matches(selector)) found = el; } catch {}
      });
      return found;
    };
    const __store = () => {
      const store = window.__deskAgentSnapshot || (window.__deskAgentSnapshot = { refs: new Map(), byEl: new WeakMap(), meta: new Map(), signatures: new Map(), seq: 0, snapshotId: 's0' });
      if (!store.meta) store.meta = new Map();
      if (!store.signatures) store.signatures = new Map();
      return store;
    };
    const __roleOf = (el) => {
      const explicit = __norm(el.getAttribute('role')).split(' ')[0];
      if (explicit) return explicit;
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      if (tag === 'a') return el.hasAttribute('href') ? 'link' : 'generic';
      if (tag === 'button' || tag === 'summary') return 'button';
      if (tag === 'select') return el.multiple ? 'listbox' : 'combobox';
      if (tag === 'textarea') return 'textbox';
      if (tag === 'option') return 'option';
      if (tag === 'input') {
        const type = (el.getAttribute('type') || 'text').toLowerCase();
        if (type === 'checkbox') return 'checkbox';
        if (type === 'radio') return 'radio';
        if (type === 'submit' || type === 'button' || type === 'reset') return 'button';
        if (type === 'file') return 'file';
        if (type === 'range') return 'slider';
        if (type === 'search') return 'searchbox';
        return 'textbox';
      }
      if (el.isContentEditable === true || el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '') return 'textbox';
      if (/^h[1-6]$/.test(tag)) return 'heading';
      if (tag === 'main') return 'main';
      if (tag === 'nav') return 'navigation';
      if (tag === 'dialog') return 'dialog';
      if (tag === 'header') return 'banner';
      if (tag === 'footer') return 'contentinfo';
      if (tag === 'aside') return 'complementary';
      if (tag === 'form') return 'form';
      if (tag === 'li') return 'listitem';
      if (tag === 'table') return 'table';
      if (tag === 'img') return 'img';
      return tag || 'generic';
    };
    const __textOf = (node) => {
      if (!node) return '';
      return __norm(node.innerText || node.textContent || '');
    };
    const __nameOf = (el) => {
      const labelledby = __norm(el.getAttribute('aria-labelledby'));
      if (labelledby) {
        const root = el.getRootNode ? el.getRootNode() : document;
        const parts = [];
        for (const id of labelledby.split(' ')) {
          const target = root && root.getElementById ? root.getElementById(id) : null;
          if (target) parts.push(__textOf(target));
        }
        const joined = __norm(parts.join(' '));
        if (joined) return joined.slice(0, 120);
      }
      let labelText = '';
      try {
        if (el.labels && el.labels.length > 0) labelText = __norm(Array.from(el.labels).map((item) => __textOf(item)).join(' '));
      } catch {}
      const aria = __norm(el.getAttribute('aria-label'));
      const value = aria || labelText || __norm(el.getAttribute('placeholder')) || __norm(el.getAttribute('title')) || __norm(el.getAttribute('alt')) || __textOf(el) || __norm(el.value) || '';
      return String(value).slice(0, 120);
    };
    const __isHidden = (el, memo) => {
      const cache = memo || new Map();
      const probe = (node) => {
        if (!node || node.nodeType !== 1) return false;
        if (cache.has(node)) return cache.get(node);
        let hidden = false;
        try {
          const win = node.ownerDocument && node.ownerDocument.defaultView ? node.ownerDocument.defaultView : window;
          const style = win.getComputedStyle(node);
          if (node.hasAttribute('inert') || node.getAttribute('aria-hidden') === 'true' || node.hidden || style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || Number(style.opacity) === 0) hidden = true;
          if (!hidden) {
            const parent = node.parentElement || (node.getRootNode && node.getRootNode().host) || null;
            hidden = probe(parent);
          }
        } catch { hidden = false; }
        cache.set(node, hidden);
        return hidden;
      };
      return probe(el);
    };
    const __isVisible = (el, memo) => {
      if (!el || __isHidden(el, memo)) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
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
    const __view = (el, rect) => {
      const doc = el.ownerDocument || document;
      const win = doc.defaultView || window;
      const left = Math.max(rect.left, 0);
      const top = Math.max(rect.top, 0);
      const right = Math.min(rect.left + rect.width, win.innerWidth || 0);
      const bottom = Math.min(rect.top + rect.height, win.innerHeight || 0);
      const inViewport = right > left && bottom > top;
      const offscreen = rect.right <= 0 || rect.bottom <= 0 || rect.left >= (win.innerWidth || 0) || rect.top >= (win.innerHeight || 0);
      let covered = false;
      let hit = null;
      if (inViewport) {
        const x = (left + right) / 2;
        const y = (top + bottom) / 2;
        try {
          const scope = el.getRootNode && el.getRootNode();
          hit = scope && scope.elementFromPoint ? scope.elementFromPoint(x, y) : doc.elementFromPoint(x, y);
          if (hit) {
            const ok = hit === el || (el.contains && el.contains(hit)) || (hit.contains && hit.contains(el));
            let labelOk = false;
            if (!ok && hit.closest) {
              const label = hit.closest('label');
              if (label && (label.control === el || (label.contains && label.contains(el)))) labelOk = true;
            }
            covered = !ok && !labelOk;
          }
        } catch {}
      }
      return { inViewport, offscreen, covered, hit };
    };
    const __describeEl = (el) => {
      if (!el) return '';
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      const name = __nameOf(el).slice(0, 40);
      return name ? tag + ' "' + name + '"' : tag;
    };
    const __contextName = (el, role) => {
      if (role === 'heading') return __textOf(el).slice(0, 120);
      const labelledby = __norm(el.getAttribute('aria-labelledby'));
      if (labelledby) {
        const root = el.getRootNode ? el.getRootNode() : document;
        const parts = [];
        for (const id of labelledby.split(' ')) {
          const target = root && root.getElementById ? root.getElementById(id) : null;
          if (target) parts.push(__textOf(target));
        }
        const joined = __norm(parts.join(' '));
        if (joined) return joined.slice(0, 120);
      }
      const label = __norm(el.getAttribute('aria-label')) || __norm(el.getAttribute('title'));
      return label.slice(0, 120);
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
      __eachElement(document, (el) => {
        if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
          try {
            const doc = el.contentDocument;
            if (doc && doc.body && doc.body.innerText) text += '\\n' + doc.body.innerText;
          } catch {}
        }
      });
      return text;
    };
    const __resolveRef = (ref) => {
      if (!ref) return null;
      const store = __store();
      const el = store.refs.get(ref);
      if (el && el.isConnected !== false) return el;
      const info = store.meta.get(ref);
      if (!info) return null;
      /* ref 失效自愈：仅当当前页面按 role + name（+ tag）唯一命中时重新绑定 */
      const memo = new Map();
      let match = null;
      let count = 0;
      __eachElement(document, (cand) => {
        if (count > 1) return;
        if (__isHidden(cand, memo)) return;
        if (__roleOf(cand) !== info.role || __nameOf(cand) !== info.name) return;
        if (info.tag && cand.tagName && cand.tagName.toLowerCase() !== info.tag) return;
        count += 1;
        match = cand;
      });
      if (count === 1 && match) {
        store.refs.set(ref, match);
        try { store.byEl.set(match, ref); } catch {}
        return match;
      }
      return null;
    };
    const __target = (ref, selector) => __resolveRef(ref) || __query(selector);
    const __missingError = (ref) => {
      const store = window.__deskAgentSnapshot;
      return ref && store && store.meta && store.meta.has(ref) ? 'stale' : 'missing';
    };
    const __depthOf = (el) => {
      let depth = 0;
      let node = el;
      while (node && depth < 10) {
        let parent = node.parentElement;
        if (!parent) {
          const root = node.getRootNode && node.getRootNode();
          parent = root && root.host ? root.host : null;
        }
        if (!parent) {
          const doc = node.ownerDocument;
          const win = doc && doc.defaultView;
          const frame = win && win.frameElement;
          if (frame) { depth += 2; node = frame; continue; }
          break;
        }
        depth += 1;
        node = parent;
      }
      return Math.min(depth, 10);
    };
    const __isInteractive = (el) => {
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      if (tag === 'a') return el.hasAttribute('href') || el.hasAttribute('role') || el.hasAttribute('onclick');
      if (tag === 'input' && (el.getAttribute('type') || '').toLowerCase() === 'hidden') return false;
      if (tag === 'button' || tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'summary') return true;
      if (tag === 'option') return false;
      if (el.isContentEditable === true || el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '') return true;
      if (el.hasAttribute('onclick')) return true;
      if (el.hasAttribute('tabindex') && el.getAttribute('tabindex') !== '-1') return true;
      const role = __norm(el.getAttribute('role')).split(' ')[0];
      return ['button','link','checkbox','radio','tab','menuitem','switch','combobox','textbox','searchbox','slider','spinbutton','listbox','menuitemcheckbox','menuitemradio'].indexOf(role) >= 0;
    };
    const __contextRole = (el) => {
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      const explicit = __norm(el.getAttribute('role')).split(' ')[0];
      if (['heading','main','navigation','dialog','alertdialog','banner','contentinfo','complementary','form','region'].indexOf(explicit) >= 0) return explicit;
      if (/^h[1-6]$/.test(tag)) return 'heading';
      if (tag === 'main') return 'main';
      if (tag === 'nav') return 'navigation';
      if (tag === 'dialog') return 'dialog';
      if (tag === 'header') return 'banner';
      if (tag === 'footer') return 'contentinfo';
      if (tag === 'aside') return 'complementary';
      if (tag === 'form' && (el.getAttribute('aria-label') || el.querySelector('h1,h2,h3'))) return 'form';
      return '';
    };
    const __statesOf = (el) => {
      const states = [];
      if (el.getAttribute('aria-expanded') === 'true') states.push('expanded');
      if (el.getAttribute('aria-expanded') === 'false') states.push('collapsed');
      if (el.getAttribute('aria-selected') === 'true') states.push('selected');
      if (el.getAttribute('aria-pressed') === 'true') states.push('pressed');
      if (el.required || el.getAttribute('aria-required') === 'true') states.push('required');
      if (el.readOnly || el.getAttribute('aria-readonly') === 'true') states.push('readonly');
      if (el.getAttribute('aria-invalid') === 'true') states.push('invalid');
      if (el.getAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') states.push('current');
      return states;
    };
    const __fireInput = (el, value, inputType) => {
      const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
      try {
        el.dispatchEvent(new win.InputEvent('input', { bubbles: true, inputType: inputType || 'insertText', data: value === undefined ? null : String(value) }));
      } catch {
        el.dispatchEvent(new win.Event('input', { bubbles: true }));
      }
      el.dispatchEvent(new win.Event('change', { bubbles: true }));
    };
  `

/* 修饰键列表 → 事件布尔字段 */
function modifierInit(modifiers: BrowserModifier[] | undefined): string {
  const mods = JSON.stringify(modifiers ?? [])
  return `ctrlKey: ${mods}.indexOf('control') >= 0, shiftKey: ${mods}.indexOf('shift') >= 0, altKey: ${mods}.indexOf('alt') >= 0, metaKey: ${mods}.indexOf('meta') >= 0`
}

/* 页面活动探针注入：DOM 静默时间 + fetch/XHR 未完成计数（幂等，失败静默） */
export function buildActivityBootstrapScript(): string {
  return `(() => {
    if (window.__deskAgentActivity) return true;
    const activity = { lastMutationAt: performance.now(), lastNetworkAt: performance.now(), pending: 0 };
    try {
      Object.defineProperty(window, '__deskAgentActivity', { value: activity, configurable: true });
    } catch {
      window.__deskAgentActivity = activity;
    }
    const touch = () => { activity.lastMutationAt = performance.now(); };
    try {
      const observer = new MutationObserver(touch);
      const target = document.documentElement || document;
      observer.observe(target, { subtree: true, childList: true, attributes: true, characterData: true });
    } catch {}
    try {
      const originalFetch = window.fetch;
      if (typeof originalFetch === 'function' && !originalFetch.__deskAgentPatched) {
        const wrappedFetch = function () {
          activity.pending += 1;
          activity.lastNetworkAt = performance.now();
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            activity.pending = Math.max(0, activity.pending - 1);
            activity.lastNetworkAt = performance.now();
          };
          try {
            const result = originalFetch.apply(this, arguments);
            if (result && typeof result.then === 'function') {
              result.then(done, done);
            } else {
              done();
            }
            return result;
          } catch (error) {
            done();
            throw error;
          }
        };
        try { Object.defineProperty(wrappedFetch, '__deskAgentPatched', { value: true }); } catch {}
        window.fetch = wrappedFetch;
      }
    } catch {}
    try {
      const proto = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
      if (proto && !proto.__deskAgentPatched && typeof proto.send === 'function') {
        const originalSend = proto.send;
        proto.send = function () {
          activity.pending += 1;
          activity.lastNetworkAt = performance.now();
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            activity.pending = Math.max(0, activity.pending - 1);
            activity.lastNetworkAt = performance.now();
          };
          try { this.addEventListener('loadend', done); } catch { done(); }
          try {
            return originalSend.apply(this, arguments);
          } catch (error) {
            done();
            throw error;
          }
        };
        try { Object.defineProperty(proto, '__deskAgentPatched', { value: true }); } catch {}
      }
    } catch {}
    return true;
  })()`
}

/* 读取页面活动状态：DOM / 网络静默时长与未完成请求数 */
export function buildActivityProbeScript(): string {
  return `(() => {
    const now = performance.now();
    const activity = window.__deskAgentActivity || (window.__deskAgentActivity = { lastMutationAt: now, lastNetworkAt: now, pending: 0 });
    const last = Math.max(activity.lastMutationAt || 0, activity.lastNetworkAt || 0);
    return {
      readyState: document.readyState,
      pending: activity.pending || 0,
      ageMs: now - last
    };
  })()`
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

/* 页面快照：语义树节点 + 稳定 ref + 变化 diff（含开放 Shadow DOM 与同源 iframe） */
export function buildSnapshotScript(
  maxNodes: number,
  filter?: { text?: string; role?: string }
): string {
  const filterValue = JSON.stringify({
    text: filter?.text ? filter.text.toLowerCase() : '',
    role: filter?.role ? filter.role.toLowerCase() : ''
  })
  return `(() => {
    ${DOM_UTILS}
    const MAX = ${maxNodes};
    const filter = ${filterValue};
    const hasFilter = Boolean(filter.text || filter.role);
    const store = __store();
    /* 首次快照作为基线，不计入「新增」变化 */
    const hadBaseline = store.signatures.size > 0;
    const memo = new Map();
    const nodes = [];
    const currentSignatures = new Map();
    const currentRefs = new Set();
    const addedRefs = [];
    const changedRefs = [];
    let totalNodes = 0;
    let contextCount = 0;
    const MAX_CONTEXT = Math.min(24, Math.max(6, Math.floor(MAX / 4)));
    __eachElement(document, (el) => {
      if (__isInteractive(el)) {
        const tag = el.tagName ? el.tagName.toLowerCase() : '';
        if (tag === 'input' && (el.getAttribute('type') || '').toLowerCase() === 'hidden') return;
        if (!__isVisible(el, memo)) return;
        const role = __roleOf(el);
        const name = __nameOf(el);
        if (hasFilter) {
          if (filter.role && role.toLowerCase() !== filter.role) return;
          if (filter.text && name.toLowerCase().indexOf(filter.text) < 0) return;
        }
        totalNodes += 1;
        if (nodes.length >= MAX) return;
        let ref = store.byEl.get(el);
        if (!ref) {
          ref = 'e' + (++store.seq);
          store.byEl.set(el, ref);
        }
        store.refs.set(ref, el);
        store.meta.set(ref, { role, name, tag });
        const value = tag === 'input' || tag === 'textarea' || tag === 'select' ? String(el.value ?? '') : undefined;
        const disabled = Boolean(el.disabled) || el.getAttribute('aria-disabled') === 'true';
        const checked = tag === 'input' && (el.type === 'checkbox' || el.type === 'radio') ? Boolean(el.checked) : undefined;
        const href = tag === 'a' ? String(el.href || '') : undefined;
        const states = __statesOf(el);
        const rect = el.getBoundingClientRect();
        const view = __view(el, rect);
        if (!hasFilter) {
          const signature = [role, name, value == null ? '' : value, disabled ? '1' : '0', checked === undefined ? '' : (checked ? '1' : '0'), states.join(','), href || ''].join('|');
          const previous = store.signatures.get(ref);
          if (previous === undefined) {
            if (hadBaseline) addedRefs.push(ref);
          } else if (previous !== signature) {
            changedRefs.push(ref);
          }
          currentSignatures.set(ref, signature);
          currentRefs.add(ref);
        }
        nodes.push({
          ref,
          role,
          name,
          value,
          disabled,
          checked,
          href,
          depth: __depthOf(el),
          states,
          inViewport: view.inViewport,
          offscreen: view.offscreen,
          covered: view.covered || undefined
        });
        return;
      }
      if (contextCount >= MAX_CONTEXT || nodes.length >= MAX) return;
      const contextRole = __contextRole(el);
      if (!contextRole) return;
      if (!__isVisible(el, memo)) return;
      const name = __contextName(el, contextRole);
      if (contextRole === 'heading' && !name) return;
      const rect = el.getBoundingClientRect();
      const view = __view(el, rect);
      nodes.push({
        ref: '',
        role: contextRole,
        name,
        depth: __depthOf(el),
        inViewport: view.inViewport,
        offscreen: view.offscreen
      });
      contextCount += 1;
    });
    const removedRefs = [];
    if (!hasFilter) {
      for (const key of Array.from(store.signatures.keys())) {
        if (!currentRefs.has(key)) removedRefs.push(key);
      }
      store.signatures = currentSignatures;
    }
    const previousId = parseInt(String(store.snapshotId || 's0').slice(1), 10);
    const snapshotId = 's' + ((Number.isFinite(previousId) ? previousId : 0) + 1);
    store.snapshotId = snapshotId;
    return {
      snapshotId,
      title: document.title,
      url: location.href,
      nodes,
      totalNodes: totalNodes,
      addedRefs,
      changedRefs,
      removedRefs: removedRefs.slice(0, 30)
    };
  })()`
}

/* 点击元素：ref 优先，selector 兜底；支持右键、多次点击与修饰键（降级路径） */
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
    const el = __target(ref, selector);
    if (!el) return { ok: false, error: __missingError(ref) };
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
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

/* 填写表单：文本 / 下拉（含多选）/ 复选 / contenteditable，可选提交 */
export function buildFillScript(fields: BrowserFillField[], submit: boolean): string {
  const fieldsValue = JSON.stringify(fields)
  return `(() => {
    ${DOM_UTILS}
    const fields = ${fieldsValue};
    const missing = [];
    const forms = new Set();
    let filled = 0;
    for (const field of fields) {
      const el = __target(field.ref, field.selector);
      if (!el) {
        missing.push(field.ref || field.selector || '?');
        continue;
      }
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      if (typeof el.focus === 'function') el.focus();
      const tag = el.tagName.toLowerCase();
      const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
      if (tag === 'select') {
        const raw = String(field.value ?? '');
        const wanted = el.multiple ? raw.split(',').map((item) => item.trim()).filter(Boolean) : [raw];
        let matched = 0;
        for (const option of Array.from(el.options)) {
          const value = String(option.value);
          const text = __norm(option.textContent || '');
          const hit = wanted.indexOf(value) >= 0 || wanted.indexOf(text) >= 0;
          if (el.multiple) {
            option.selected = hit;
            if (hit) matched += 1;
          } else if (hit) {
            el.value = option.value;
            matched += 1;
            break;
          }
        }
        if (matched === 0) {
          missing.push(field.ref || field.selector || raw || '?');
          continue;
        }
        __fireInput(el, raw, 'insertText');
      } else if (tag === 'input' && (el.type === 'checkbox' || el.type === 'radio')) {
        el.checked = field.checked === undefined ? true : Boolean(field.checked);
        __fireInput(el, undefined, 'insertText');
      } else if (el.isContentEditable) {
        el.textContent = String(field.value ?? '');
        __fireInput(el, field.value ?? '', 'insertText');
      } else if (tag === 'input' || tag === 'textarea') {
        const proto = tag === 'textarea' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(el, String(field.value ?? ''));
        else el.value = String(field.value ?? '');
        __fireInput(el, field.value ?? '', 'insertText');
      } else {
        el.textContent = String(field.value ?? '');
        __fireInput(el, field.value ?? '', 'insertText');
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

/* 定位元素并返回顶层视口坐标：含可操作检查（可见 / 禁用 / 遮挡 / 两帧稳定） */
export function buildTargetScript(input: {
  ref?: string
  selector?: string
  focus?: boolean
  scroll?: boolean
  stable?: boolean
}): string {
  const ref = input.ref ? JSON.stringify(input.ref) : 'null'
  const selector = input.selector ? JSON.stringify(input.selector) : 'null'
  const focus = input.focus === true
  const scroll = input.scroll !== false
  const stable = input.stable === true
  const stableWait = stable
    ? `if (document.visibilityState === 'visible') await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));`
    : ''
  return `(${stable ? 'async ' : ''}() => {
    ${DOM_UTILS}
    const ref = ${ref};
    const selector = ${selector};
    /* 仅按键场景允许回落到当前焦点；点击等显式定位场景缺目标时必须报错 */
    const el = ref
      ? __resolveRef(ref)
      : selector
        ? __query(selector)
        : ${focus} ? __activeEl() : null;
    if (!el) return { ok: false, error: __missingError(ref) };
    if (${scroll}) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    /* 仅可见页等待两帧确认位置稳定；隐藏页 rAF 被挂起时跳过，避免动作卡住 */
    ${stableWait}
    if (__isHidden(el)) return { ok: false, error: __missingError(ref) === 'stale' ? 'stale' : 'hidden' };
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { ok: false, error: __missingError(ref) === 'stale' ? 'stale' : 'hidden' };
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return { ok: false, error: 'disabled' };
    const view = __view(el, rect);
    if (view.covered) {
      return { ok: false, error: 'covered', coveredBy: __describeEl(view.hit) };
    }
    if (${focus} && typeof el.focus === 'function') el.focus();
    const top = __topRect(el);
    const name = __nameOf(el).slice(0, 40);
    return {
      ok: true,
      x: top.left + top.width / 2,
      y: top.top + top.height / 2,
      width: top.width,
      height: top.height,
      name,
      role: __roleOf(el),
      inViewport: view.inViewport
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
    const el = __target(ref, selector) || __activeEl();
    if (!el) return { ok: false, error: __missingError(ref) };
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
      const el = __target(ref, selector);
      if (!el) return { ok: false, error: __missingError(ref) };
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      return { ok: true, target: true, scrollY: Math.round(window.scrollY) };
    }
    const direction = ${direction};
    const amount = ${amount} > 0 ? ${amount} : Math.round(window.innerHeight * 0.8);
    if (direction === 'top') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (direction === 'bottom') {
      window.scrollTo({ top: document.body ? document.body.scrollHeight : document.documentElement.scrollHeight, behavior: 'instant' });
    } else {
      window.scrollBy({ top: direction === 'up' ? -amount : amount, behavior: 'instant' });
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
    let el = ref || selector ? __target(ref, selector) : null;
    let x = ${fallbackX};
    let y = ${fallbackY};
    if (el) {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const rect = __localRect(el);
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    } else {
      el = document.elementFromPoint(x, y);
    }
    if (!el) return { ok: false, error: __missingError(ref) };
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
      const el = __target(target.ref, target.selector);
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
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
    const el = __target(ref, selector) || __activeEl();
    if (!el) return { ok: false, error: __missingError(ref) };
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
    __fireInput(el, '', 'deleteContentBackward');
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
    const el = __target(ref, selector) || __activeEl();
    if (!el) return { ok: false, error: __missingError(ref) };
    if (typeof el.focus === 'function') el.focus();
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
    __fireInput(el, text, 'insertText');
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
