/*
 * 浏览器 Agent 页面运行时：页面级常驻能力 + 紧凑命令脚本。
 *   - 页面加载完成时安装一次 window.__deskAgentRuntime，后续动作只发送小体积命令；
 *   - 运行时内置语义树快照（缓存 / 变化 diff / 子树范围）、可操作定位、点击 / 填写 / 输入 / 拖拽 / 滚动与对话框拦截；
 *   - 活动探针（DOM 静默 + 网络计数）与快照脏标记同源维护，供渲染层事件化等待使用。
 *
 * @author xuxueli 2026-10-25
 */

/* 页面运行时版本：命令脚本校验版本，不一致时重新安装 */
const BROWSER_RUNTIME_VERSION = '2'

/* 安装脚本：幂等注入 window.__deskAgentRuntime（含活动探针与原生对话框拦截） */
export function buildRuntimeInstallScript(): string {
  return `(() => {
    const VERSION = ${JSON.stringify(BROWSER_RUNTIME_VERSION)};
    if (window.__deskAgentRuntime && window.__deskAgentRuntime.version === VERSION) return true;
    const __norm = (value) => String(value == null ? '' : value).replace(/\\s+/g, ' ').trim();
    const __eachElement = (root, visit, includeRoot) => {
      if (!root) return;
      if (includeRoot && root.nodeType === 1) visit(root);
      const doc = root.ownerDocument || root;
      let walker;
      try { walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT); } catch { return; }
      let node = walker.nextNode();
      while (node) {
        visit(node);
        if (node.shadowRoot) __eachElement(node.shadowRoot, visit, false);
        if (node.tagName === 'IFRAME' || node.tagName === 'FRAME') {
          try {
            const child = node.contentDocument;
            if (child) __eachElement(child, visit, false);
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
      const store = window.__deskAgentSnapshot || (window.__deskAgentSnapshot = { refs: new Map(), byEl: new WeakMap(), meta: new Map(), signatures: new Map(), seq: 0, snapshotId: 's0', hints: {} });
      if (!store.meta) store.meta = new Map();
      if (!store.signatures) store.signatures = new Map();
      if (!store.hints) store.hints = {};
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
    const __hitOk = (el, hit) => {
      if (!hit) return false;
      if (hit === el || (el.contains && el.contains(hit)) || (hit.contains && hit.contains(el))) return true;
      try {
        const label = hit.closest && hit.closest('label');
        return Boolean(label && (label.control === el || (label.contains && label.contains(el))));
      } catch { return false; }
    };
    const __view = (el, rect, deep) => {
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
        const scope = el.getRootNode && el.getRootNode();
        const sample = (x, y) => {
          try {
            return scope && scope.elementFromPoint ? scope.elementFromPoint(x, y) : doc.elementFromPoint(x, y);
          } catch { return null; }
        };
        const cx = (left + right) / 2;
        const cy = (top + bottom) / 2;
        hit = sample(cx, cy);
        if (!__hitOk(el, hit)) {
          /* 中心被遮时，再采样内缩四角：任一点可命中即视为可点（deep 模式） */
          let anyOk = false;
          if (deep) {
            const insetX = Math.min(4, (right - left) / 4);
            const insetY = Math.min(4, (bottom - top) / 4);
            const points = [
              [left + insetX, top + insetY],
              [right - insetX, top + insetY],
              [left + insetX, bottom - insetY],
              [right - insetX, bottom - insetY]
            ];
            for (const point of points) {
              const candidate = sample(point[0], point[1]);
              if (__hitOk(el, candidate)) {
                anyOk = true;
                hit = candidate;
                break;
              }
            }
          }
          covered = !anyOk;
        }
      }
      return { inViewport, offscreen, covered, hit };
    };
    const __describeEl = (el) => {
      if (!el) return '';
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      const name = __nameOf(el).slice(0, 40);
      return name ? tag + ' "' + name + '"' : tag;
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
      const info = store.meta.get(ref) || store.hints[ref];
      if (!info) return null;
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
        store.meta.set(ref, info);
        return match;
      }
      return null;
    };
    const __target = (ref, selector) => __resolveRef(ref) || __query(selector);
    const __missingError = (ref) => {
      const store = window.__deskAgentSnapshot;
      if (ref && store && ((store.meta && store.meta.has(ref)) || (store.hints && store.hints[ref]))) return 'stale';
      return 'missing';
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
      if (el.ownerDocument && el.ownerDocument.activeElement === el) states.push('focused');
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
    const __markDirty = () => {
      const activity = window.__deskAgentActivity;
      if (activity) activity.dirty = true;
    };
    const __frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

    /* ===== 页面活动探针（DOM 静默 / 网络请求计数 / 快照脏标记） ===== */
    const activity = window.__deskAgentActivity || { lastMutationAt: performance.now(), lastNetworkAt: performance.now(), pending: 0, dirty: true };
    try { Object.defineProperty(window, '__deskAgentActivity', { value: activity, configurable: true }); } catch { window.__deskAgentActivity = activity; }
    if (!activity.__installed) {
      activity.__installed = true;
      const touch = () => { activity.lastMutationAt = performance.now(); activity.dirty = true; };
      try {
        const observer = new MutationObserver(touch);
        observer.observe(document.documentElement || document, { subtree: true, childList: true, attributes: true, characterData: true });
      } catch {}
      try {
        window.addEventListener('scroll', () => { activity.dirty = true; }, true);
        window.addEventListener('resize', () => { activity.dirty = true; }, true);
        document.addEventListener('focusin', () => { activity.dirty = true; }, true);
        document.addEventListener('focusout', () => { activity.dirty = true; }, true);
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
              activity.dirty = true;
            };
            try {
              const result = originalFetch.apply(this, arguments);
              if (result && typeof result.then === 'function') result.then(done, done);
              else done();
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
              activity.dirty = true;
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
    }

    /* ===== 原生对话框拦截 ===== */
    if (!window.__deskAgentDialogHooked) {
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
    }

    const api = {
      version: VERSION,
      setHints(hints) {
        const store = __store();
        store.hints = hints && typeof hints === 'object' ? hints : {};
        return true;
      },
      activity() {
        const now = performance.now();
        const last = Math.max(activity.lastMutationAt || 0, activity.lastNetworkAt || 0);
        return { readyState: document.readyState, pending: activity.pending || 0, ageMs: now - last };
      },
      read(input) {
        const selector = input && input.selector;
        const root = selector ? __query(selector) : (document.body || document.documentElement);
        if (!root) return { title: document.title, url: location.href, missing: true };
        const text = selector ? (root.innerText || root.textContent || '') : __pageText();
        return { title: document.title, url: location.href, text };
      },
      snapshot(input) {
        const MAX = Math.max(10, Math.min(Math.floor((input && input.maxNodes) || 120), 300));
        const filter = input && input.filter ? input.filter : {};
        const filterText = filter.text ? String(filter.text).toLowerCase() : '';
        const filterRole = filter.role ? String(filter.role).toLowerCase() : '';
        const hasFilter = Boolean(filterText || filterRole);
        const scopeSelector = input && input.scope ? String(input.scope) : '';
        const scoped = hasFilter || Boolean(scopeSelector);
        const store = __store();
        if (!scoped && activity && !activity.dirty && store.lastSnapshot && store.lastSnapshot.maxNodes === MAX && store.lastSnapshot.nodes) {
          return {
            snapshotId: store.lastSnapshot.snapshotId,
            title: document.title,
            url: location.href,
            nodes: store.lastSnapshot.nodes,
            totalNodes: store.lastSnapshot.totalNodes,
            addedRefs: [],
            changedRefs: [],
            removedRefs: []
          };
        }
        let root = document;
        if (scopeSelector) {
          root = __query(scopeSelector);
          if (!root) {
            return { snapshotId: store.snapshotId, title: document.title, url: location.href, nodes: [], totalNodes: 0, addedRefs: [], changedRefs: [], removedRefs: [], missing: true };
          }
        }
        const previousBaseline = store.signatures.size > 0;
        const memo = new Map();
        const nodes = [];
        const currentSignatures = new Map();
        const currentRefs = new Set();
        const addedRefs = [];
        const changedRefs = [];
        let totalNodes = 0;
        let contextCount = 0;
        const MAX_CONTEXT = Math.min(24, Math.max(6, Math.floor(MAX / 4)));
        const visit = (el) => {
          if (__isInteractive(el)) {
            const tag = el.tagName ? el.tagName.toLowerCase() : '';
            if (tag === 'input' && (el.getAttribute('type') || '').toLowerCase() === 'hidden') return;
            if (!__isVisible(el, memo)) return;
            const role = __roleOf(el);
            const name = __nameOf(el);
            if (hasFilter) {
              if (filterRole && role.toLowerCase() !== filterRole) return;
              if (filterText && name.toLowerCase().indexOf(filterText) < 0) return;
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
            if (!scoped) {
              const signature = [role, name, value == null ? '' : value, disabled ? '1' : '0', checked === undefined ? '' : (checked ? '1' : '0'), states.join(','), href || ''].join('|');
              const previous = store.signatures.get(ref);
              if (previous === undefined) {
                if (previousBaseline) addedRefs.push(ref);
              } else if (previous !== signature) {
                changedRefs.push(ref);
              }
              currentSignatures.set(ref, signature);
              currentRefs.add(ref);
            }
            nodes.push({ ref, role, name, value, disabled, checked, href, tag, depth: __depthOf(el), states, inViewport: view.inViewport, offscreen: view.offscreen, covered: view.covered || undefined });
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
          nodes.push({ ref: '', role: contextRole, name, depth: __depthOf(el), inViewport: view.inViewport, offscreen: view.offscreen });
          contextCount += 1;
        };
        if (scopeSelector) __eachElement(root, visit, root.nodeType === 1);
        else __eachElement(document, visit, false);
        const removedRefs = [];
        if (!scoped) {
          for (const key of Array.from(store.signatures.keys())) {
            if (!currentRefs.has(key)) removedRefs.push(key);
          }
          store.signatures = currentSignatures;
        }
        const previousId = parseInt(String(store.snapshotId || 's0').slice(1), 10);
        const snapshotId = 's' + ((Number.isFinite(previousId) ? previousId : 0) + 1);
        store.snapshotId = snapshotId;
        const result = {
          snapshotId,
          title: document.title,
          url: location.href,
          nodes,
          totalNodes,
          addedRefs,
          changedRefs,
          removedRefs: removedRefs.slice(0, 30)
        };
        if (!scoped) {
          store.lastSnapshot = { maxNodes: MAX, snapshotId, nodes, totalNodes };
          if (activity) activity.dirty = false;
        }
        return result;
      },
      async target(input) {
        const ref = input && input.ref ? input.ref : null;
        const selector = input && input.selector ? input.selector : null;
        const focus = Boolean(input && input.focus);
        const scroll = !input || input.scroll !== false;
        const stable = Boolean(input && input.stable);
        const lenient = Boolean(input && input.lenient);
        const el = ref ? __resolveRef(ref) : selector ? __query(selector) : focus ? __activeEl() : null;
        if (!el) return { ok: false, error: __missingError(ref) };
        if (scroll) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        if (stable && document.visibilityState === 'visible') {
          const first = el.getBoundingClientRect();
          await __frame();
          const second = el.getBoundingClientRect();
          if (first.left !== second.left || first.top !== second.top || first.width !== second.width || first.height !== second.height) {
            await __frame();
          }
        }
        const rect = el.getBoundingClientRect();
        let view = { inViewport: true, covered: false, hit: null };
        if (!lenient) {
          if (__isHidden(el)) return { ok: false, error: __missingError(ref) === 'stale' ? 'stale' : 'hidden' };
          if (rect.width <= 0 || rect.height <= 0) return { ok: false, error: __missingError(ref) === 'stale' ? 'stale' : 'hidden' };
          if (el.disabled || el.getAttribute('aria-disabled') === 'true') return { ok: false, error: 'disabled' };
          view = __view(el, rect, true);
          if (view.covered) return { ok: false, error: 'covered', coveredBy: __describeEl(view.hit) };
        }
        if (focus && typeof el.focus === 'function') el.focus();
        const top = __topRect(el);
        return {
          ok: true,
          x: top.left + top.width / 2,
          y: top.top + top.height / 2,
          width: top.width,
          height: top.height,
          name: __nameOf(el).slice(0, 40),
          role: __roleOf(el),
          inViewport: view.inViewport
        };
      },
      click(input) {
        const ref = input && input.ref ? input.ref : null;
        const selector = input && input.selector ? input.selector : null;
        const el = __target(ref, selector);
        if (!el) return { ok: false, error: __missingError(ref) };
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const rect = el.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
        const button = input && input.button === 'right' ? 2 : 0;
        const modifiers = (input && input.modifiers) || [];
        const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, button, ctrlKey: modifiers.indexOf('control') >= 0, shiftKey: modifiers.indexOf('shift') >= 0, altKey: modifiers.indexOf('alt') >= 0, metaKey: modifiers.indexOf('meta') >= 0 };
        const count = Math.max(1, Math.min(3, Number((input && input.count) || 1)));
        for (let i = 0; i < count; i += 1) {
          if (button === 2) {
            el.dispatchEvent(new win.MouseEvent('contextmenu', init));
          } else if (modifiers.length > 0) {
            el.dispatchEvent(new win.MouseEvent('click', init));
          } else if (typeof el.click === 'function') {
            el.click();
          } else {
            el.dispatchEvent(new win.MouseEvent('click', init));
          }
        }
        __markDirty();
        return { ok: true };
      },
      fill(input) {
        const fields = (input && input.fields) || [];
        const submit = Boolean(input && input.submit);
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
        if (submit) {
          let submitted = false;
          for (const form of forms) {
            if (typeof form.requestSubmit === 'function') {
              form.requestSubmit();
              submitted = true;
            }
          }
          if (!submitted && forms.size === 0) return { ok: false, filled, missing, error: 'form-missing' };
        }
        __markDirty();
        return { ok: true, filled, missing };
      },
      probe(input) {
        const selector = input && input.selector;
        const text = input && input.text;
        const matched = (selector && __query(selector)) || (text && __pageText().includes(text));
        return { matched: Boolean(matched), title: document.title, url: location.href };
      },
      press(input) {
        const ref = input && input.ref ? input.ref : null;
        const selector = input && input.selector ? input.selector : null;
        const key = String((input && input.key) || '');
        const modifiers = (input && input.modifiers) || [];
        const el = __target(ref, selector) || __activeEl();
        if (!el) return { ok: false, error: __missingError(ref) };
        if (typeof el.focus === 'function') el.focus();
        const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
        const init = { key, code: key, bubbles: true, cancelable: true, view: win, ctrlKey: modifiers.indexOf('control') >= 0, shiftKey: modifiers.indexOf('shift') >= 0, altKey: modifiers.indexOf('alt') >= 0, metaKey: modifiers.indexOf('meta') >= 0 };
        el.dispatchEvent(new win.KeyboardEvent('keydown', init));
        el.dispatchEvent(new win.KeyboardEvent('keypress', init));
        el.dispatchEvent(new win.KeyboardEvent('keyup', init));
        __markDirty();
        return { ok: true, active: el.tagName ? el.tagName.toLowerCase() : '' };
      },
      scroll(input) {
        const ref = input && input.ref ? input.ref : null;
        const selector = input && input.selector ? input.selector : null;
        if (ref || selector) {
          const el = __target(ref, selector);
          if (!el) return { ok: false, error: __missingError(ref) };
          el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
          __markDirty();
          return { ok: true, target: true, scrollY: Math.round(window.scrollY) };
        }
        const direction = (input && input.direction) || 'down';
        const amount = Number(input && input.amount) > 0 ? Number(input.amount) : Math.round(window.innerHeight * 0.8);
        if (direction === 'top') {
          window.scrollTo({ top: 0, behavior: 'instant' });
        } else if (direction === 'bottom') {
          window.scrollTo({ top: document.body ? document.body.scrollHeight : document.documentElement.scrollHeight, behavior: 'instant' });
        } else {
          window.scrollBy({ top: direction === 'up' ? -amount : amount, behavior: 'instant' });
        }
        __markDirty();
        return { ok: true, scrollY: Math.round(window.scrollY) };
      },
      coordinateClick(input) {
        const x = Math.round(Number(input && input.x) || 0);
        const y = Math.round(Number(input && input.y) || 0);
        const el = document.elementFromPoint(x, y);
        if (!el) return { ok: false, error: 'missing' };
        const button = input && input.button === 'right' ? 2 : 0;
        const count = Math.max(1, Math.min(3, Number((input && input.count) || 1)));
        const modifiers = (input && input.modifiers) || [];
        const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, button, ctrlKey: modifiers.indexOf('control') >= 0, shiftKey: modifiers.indexOf('shift') >= 0, altKey: modifiers.indexOf('alt') >= 0, metaKey: modifiers.indexOf('meta') >= 0 };
        for (let i = 0; i < count; i += 1) {
          if (button === 2) el.dispatchEvent(new MouseEvent('contextmenu', init));
          else el.dispatchEvent(new MouseEvent('click', init));
        }
        __markDirty();
        return { ok: true };
      },
      move(input) {
        const ref = input && input.ref ? input.ref : null;
        const selector = input && input.selector ? input.selector : null;
        let x = Number.isFinite(Number(input && input.x)) ? Math.round(Number(input.x)) : 0;
        let y = Number.isFinite(Number(input && input.y)) ? Math.round(Number(input.y)) : 0;
        let el = ref || selector ? __target(ref, selector) : null;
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
      },
      drag(input) {
        const resolvePoint = (target) => {
          if (!target) return null;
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
        const from = resolvePoint(input && input.from);
        const to = resolvePoint(input && input.to);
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
        __markDirty();
        return { ok: true };
      },
      clear(input) {
        const ref = input && input.ref ? input.ref : null;
        const selector = input && input.selector ? input.selector : null;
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
        __markDirty();
        return { ok: true };
      },
      type(input) {
        const ref = input && input.ref ? input.ref : null;
        const selector = input && input.selector ? input.selector : null;
        const text = String((input && input.text) || '');
        const el = __target(ref, selector) || __activeEl();
        if (!el) return { ok: false, error: __missingError(ref) };
        if (typeof el.focus === 'function') el.focus();
        const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
        const base = input && input.clear === true ? '' : (el.isContentEditable ? (el.textContent || '') : String(el.value || ''));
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
        __markDirty();
        return { ok: true, value: next };
      },
      dialog(input) {
        const action = (input && input.action) || 'list';
        if (action !== 'list') {
          window.__deskAgentDialogPolicy = {
            action: action === 'accept' ? 'accept' : 'dismiss',
            promptText: String((input && input.promptText) || '')
          };
        }
        return { dialogs: window.__deskAgentDialogs || [] };
      }
    };
    window.__deskAgentRuntime = api;
    return true;
  })()`
}

/* 生成紧凑命令脚本：校验运行时版本 → 注入 ref 线索 → 调用运行时方法 */
export function buildRuntimeCommandScript(
  method: string,
  input?: unknown,
  hints?: Record<string, { role: string; name: string; tag?: string }>
): string {
  const methodValue = JSON.stringify(method)
  const inputValue = JSON.stringify(input ?? {})
  const hintValue = JSON.stringify(hints ?? {})
  return `(() => {
    const r = window.__deskAgentRuntime;
    if (!r || r.version !== ${JSON.stringify(BROWSER_RUNTIME_VERSION)}) return { __runtimeMissing: true };
    r.setHints(${hintValue});
    return r[${methodValue}](${inputValue});
  })()`
}

/* 页面活动探针：运行时未就绪时返回兜底值，避免等待被异常阻断 */
export function buildActivityProbeScript(): string {
  return `(() => {
    const r = window.__deskAgentRuntime;
    if (!r || r.version !== ${JSON.stringify(BROWSER_RUNTIME_VERSION)}) return { readyState: document.readyState, pending: 0, ageMs: 100000 };
    return r.activity();
  })()`
}
