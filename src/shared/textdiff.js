/* Grafema — compara dos textos: primero por párrafos y, dentro de los que cambiaron, por palabras. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GrafemaTextDiff = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MAX_CELLS = 4e6; // shortcut: por encima de esto se marca el tramo entero como cambiado; usar Myers si molesta en capítulos enormes

  // Devuelve [{ t:'same'|'del'|'ins', v }] para dos listas.
  function lcs(a, b) {
    let s = 0, ea = a.length, eb = b.length;
    while (s < ea && s < eb && a[s] === b[s]) s++;
    while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
    const out = a.slice(0, s).map((v) => ({ t: 'same', v }));
    const A = a.slice(s, ea), B = b.slice(s, eb), n = A.length, m = B.length;
    if (n * m > MAX_CELLS) { A.forEach((v) => out.push({ t: 'del', v })); B.forEach((v) => out.push({ t: 'ins', v })); }
    else {
      const w = m + 1, T = new Uint32Array((n + 1) * w);
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i * w + j] = A[i] === B[j] ? T[(i + 1) * w + j + 1] + 1 : Math.max(T[(i + 1) * w + j], T[i * w + j + 1]);
      let i = 0, j = 0;
      while (i < n || j < m) {
        if (i < n && j < m && A[i] === B[j]) { out.push({ t: 'same', v: A[i] }); i++; j++; }
        else if (i < n && (j >= m || T[(i + 1) * w + j] >= T[i * w + j + 1])) out.push({ t: 'del', v: A[i++] });
        else out.push({ t: 'ins', v: B[j++] });
      }
    }
    a.slice(ea).forEach((v) => out.push({ t: 'same', v }));
    return out;
  }
  const join = (parts) => parts.reduce((o, p) => { const l = o[o.length - 1]; if (l && l.t === p.t) l.v += p.v; else o.push({ t: p.t, v: p.v }); return o; }, []);

  // Listas de párrafos -> [[{t,v}, …], …]: un arreglo de tramos por cada párrafo que se muestra.
  function diff(before, after) {
    const out = [];
    let dels = [], inss = [];
    const flush = () => {
      const pairs = Math.min(dels.length, inss.length);
      for (let i = 0; i < pairs; i++) out.push(join(lcs(dels[i].split(/(\s+)/), inss[i].split(/(\s+)/))));
      dels.slice(pairs).forEach((v) => out.push([{ t: 'del', v }]));
      inss.slice(pairs).forEach((v) => out.push([{ t: 'ins', v }]));
      dels = []; inss = [];
    };
    for (const p of lcs(before, after)) {
      if (p.t === 'del') dels.push(p.v); else if (p.t === 'ins') inss.push(p.v); else { flush(); out.push([p]); }
    }
    flush();
    return out;
  }
  return { diff };
});
