/* DinoCaza AR — calidad adaptable
   Mide los cuadros por segundo y ajusta la resolución, las sombras y el detalle
   para que el juego vaya fluido en cualquier celular. */
(function () {
  'use strict';
  var DC = window.DC;

  DC.Perf = {
    attach: function (renderer, opts) {
      opts = opts || {};
      var dpr = window.devicePixelRatio || 1;
      var max = Math.min(dpr, opts.max || 1.75), min = Math.min(max, opts.min || 0.85);
      var pr = Math.min(max, opts.start || 1.5);
      renderer.setPixelRatio(pr);
      var shadows = renderer.shadowMap.enabled;
      if (shadows) renderer.shadowMap.autoUpdate = false;
      var acc = 0, frames = 0, good = 0, bad = 0, n = 0, low = false;
      var T = {
        fps: 60, low: false,
        /* llamar una vez por cuadro, antes de dibujar */
        tick: function (dt) {
          n++;
          /* sombras: se recalculan cada 2 cuadros (cada 3 en modo ahorro) */
          if (shadows && renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = n % (low ? 3 : 2) === 0;
          if (document.hidden) return;
          acc += dt; frames++;
          if (acc < 2) return;
          var fps = frames / acc; T.fps = fps; acc = 0; frames = 0;
          if (fps < 40) { bad++; good = 0; } else if (fps > 56) { good++; bad = 0; } else { good = 0; bad = 0; }
          if (bad >= 1 && pr > min + 0.01) { pr = Math.max(min, pr - 0.25); renderer.setPixelRatio(pr); bad = 0; }
          else if (bad >= 2 && !low) {
            /* ya en la resolución mínima: menos detalle */
            low = true; T.low = true; bad = 0;
            if (opts.onLow) opts.onLow();
          } else if (good >= 3 && pr < max - 0.01) { pr = Math.min(max, pr + 0.25); renderer.setPixelRatio(pr); good = 0; }
        },
        pixelRatio: function () { return pr; }
      };
      return T;
    }
  };
})();
