/* Loresmith prototype runtime
 * A tiny template engine that renders each page's <template id="dc-main">.
 * Supports {{holes}}, <template data-sc="for|if">, <dc-import>, onClick/onChange handlers and setState.
 */
(function () {
  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(patch) {
      const next = typeof patch === 'function' ? patch(this.state, this.props) : patch;
      this.state = Object.assign({}, this.state, next);
      if (this.__rerender) this.__rerender();
    }
    forceUpdate() { if (this.__rerender) this.__rerender(); }
  }
  window.DCLogic = DCLogic;

  const WHOLE = /^\s*\{\{\s*([^{}]+?)\s*\}\}\s*$/;
  const ANY = /\{\{\s*([^{}]+?)\s*\}\}/g;
  const defs = {};

  function getDef(name) {
    if (defs[name]) return defs[name];
    const tpl = document.getElementById('dc-' + name);
    const sc = document.getElementById('dc-' + name + '-script');
    const Cls = sc
      ? new Function('DCLogic', sc.textContent + '\n;return Component;')(DCLogic)
      : class extends DCLogic { renderVals() { return {}; } };
    return (defs[name] = { tpl, Cls });
  }

  function lookup(scope, expr) {
    expr = expr.trim();
    if (expr === 'true') return true;
    if (expr === 'false') return false;
    if (expr === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(expr)) return Number(expr);
    if (/^(['"]).*\1$/.test(expr)) return expr.slice(1, -1);
    let v = scope;
    for (const p of expr.split('.')) { if (v == null) return undefined; v = v[p]; }
    return v;
  }
  const str = (v) => (v == null ? '' : String(v));
  const interp = (s, scope) => s.replace(ANY, (_, e) => str(lookup(scope, e)));
  const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const holeValue = (raw, scope) => { const m = (raw || '').match(WHOLE); return m ? lookup(scope, m[1]) : raw; };

  function renderChildren(src, scope, out) { for (const n of src.childNodes) renderNode(n, scope, out); }

  function renderNode(n, scope, out) {
    if (n.nodeType === 3) {
      const t = n.nodeValue;
      out.appendChild(document.createTextNode(t.indexOf('{{') >= 0 ? interp(t, scope) : t));
      return;
    }
    if (n.nodeType !== 1) return;
    const tag = n.localName;

    if (tag === 'template' && n.hasAttribute('data-sc')) {
      if (n.getAttribute('data-sc') === 'for') {
        const list = holeValue(n.getAttribute('list'), scope) || [];
        const as = n.getAttribute('as') || 'item';
        Array.from(list).forEach((item, i) => {
          const s = Object.create(scope); s[as] = item; s.$index = i;
          renderChildren(n.content, s, out);
        });
      } else {
        const v = holeValue(n.getAttribute('value'), scope);
        if (v && v !== 'false') renderChildren(n.content, scope, out);
      }
      return;
    }

    if (tag === 'dc-import') {
      const props = {};
      for (const a of n.attributes) {
        if (a.name === 'name' || a.name.startsWith('hint-')) continue;
        const m = a.value.match(WHOLE);
        props[camel(a.name)] = m ? lookup(scope, m[1]) : interp(a.value, scope);
      }
      const host = document.createElement('div');
      host.style.display = 'contents';
      out.appendChild(host);
      mount(n.getAttribute('name'), props, host);
      return;
    }

    const el = n.cloneNode(false);
    for (const a of Array.from(n.attributes)) {
      if (a.value.indexOf('{{') < 0) continue;
      const name = a.name;
      const m = a.value.match(WHOLE);
      if (!m) { el.setAttribute(name, interp(a.value, scope)); continue; }
      const v = lookup(scope, m[1]);
      if (/^on/i.test(name)) {
        el.removeAttribute(name);
        if (typeof v === 'function') el.addEventListener(name.slice(2).toLowerCase(), v);
        continue;
      }
      if (name === 'checked') { el.removeAttribute(name); el.checked = !!v; if (v) el.setAttribute('checked', ''); continue; }
      if (name === 'value') { el.setAttribute('value', str(v)); el.value = str(v); continue; }
      if (v === false || v == null) { el.removeAttribute(name); continue; }
      el.setAttribute(name, str(v));
    }
    renderChildren(tag === 'template' ? n.content : n, scope, tag === 'template' ? el.content : el);
    out.appendChild(el);
  }

  function mount(name, props, host) {
    const { tpl, Cls } = getDef(name);
    const inst = new Cls(props);
    const draw = () => {
      const vals = inst.renderVals ? inst.renderVals() : {};
      const frag = document.createDocumentFragment();
      renderChildren(tpl.content, Object.assign({}, vals), frag);
      host.replaceChildren(frag);
    };
    inst.__rerender = draw;
    draw();
    if (inst.componentDidMount) inst.componentDidMount();
  }

  document.addEventListener('DOMContentLoaded', () => mount('main', {}, document.getElementById('app')));
})();
