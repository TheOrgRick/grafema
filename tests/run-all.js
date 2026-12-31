'use strict';
// Ejecuta las pruebas automáticas (sin dependencias). Uso: node tests/run-all.js
const files = require('fs').readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort().map((f) => './' + f);
(async () => {
  let failed = 0, passed = 0;
  for (const f of files) {
    try { const r = await require(f)(); passed = r.passed; failed = r.failed; } catch (e) { console.log('  ✗ ' + f + ': ' + e.message); failed++; }
  }
  console.log(`\n${failed ? '✗' : '✓'} ${passed} pruebas correctas, ${failed} con fallos`);
  process.exit(failed ? 1 : 0);
})();
