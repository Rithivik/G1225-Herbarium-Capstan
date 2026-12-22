(() => {
  'use strict';

  const CANVAS_WIDTH = 960;
  const CANVAS_HEIGHT = 600;
  const MAX_LEVEL = 5;
  const MAX_DT = 0.05;

  const COLORS = {
    waterBase: '#153b3a',
    waterDeep: '#0d2928',
    waterHighlight: '#2b6a66',
    waterFoam: 'rgba(168, 214, 206, 0.22)',
    stoneBase: '#2a332d',
    stoneMortar: '#1b221e',
    brassBright: '#e3c782',
    brassMid: '#b99346',
    brassDark: '#6f5321',
    brassTrimLine: 'rgba(214, 178, 98, 0.72)',
    emeraldDark: '#13281d',
    vellumDark: '#1b2720',
    floraGold: '#cfb16a',
    floraSage: '#7ea286',
    floraPetal: '#d8d4be'
  };

  const ZONES = {
    topCanal: { x: 0, y: 0, w: 960, h: 180 },
    walkway: { x: 0, y: 180, w: 960, h: 240 },
    bottomCanal: { x: 0, y: 420, w: 960, h: 180 },
    topDock: { x: 840, y: 0, w: 120, h: 180 },
    bottomDock: { x: 840, y: 420, w: 120, h: 180 }
  };

  const INITIAL_CAPSTANS = [
    {
      id: 'west',
      numeral: 'I',
      flora: 'fern',
      x: 300,
      y: 215,
      plinthRadius: 30,
      discRadius: 20,
      angle: Math.PI / 4
    },
    {
      id: 'east',
      numeral: 'II',
      flora: 'blossom',
      x: 640,
      y: 215,
      plinthRadius: 30,
      discRadius: 20,
      angle: Math.PI / 4
    }
  ];

  // Deterministic PRNG so procedural stone weathering stays consistent across frames.
  function createRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function buildWaterSpecks(seed, zone, count) {
    const rng = createRng(seed);
    const specks = [];
    for (let i = 0; i < count; i += 1) {
      specks.push({
        x: rng() * zone.w,
        y: zone.y + 18 + rng() * (zone.h - 36),
        length: 14 + rng() * 28,
        speed: 12 + rng() * 16,
        phase: rng() * Math.PI * 2,
        alpha: 0.06 + rng() * 0.1
      });
    }
    return specks;
  }

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const levelIndicatorEl = document.getElementById('level-indicator');
  const restartBtnEl = document.getElementById('restart-btn');

  if (!canvas || !ctx) {
    return;
  }

  const state = {
    level: 1,
    elapsedTime: 0,
    dt: 0,
    lastTimestamp: 0,
    rafId: 0,
    restartPulse: 0,
    keys: new Set(),
    capstans: INITIAL_CAPSTANS.map((item) => ({ ...item }))
  };

  const waterAmbient = {
    top: buildWaterSpecks(122501, ZONES.topCanal, 28),
    bottom: buildWaterSpecks(122502, ZONES.bottomCanal, 28)
  };

  let staticWalkwayCanvas = null;
  let staticIronworkCanvas = null;
  let restartButtonTimer = 0;

  function updateHud() {
    if (levelIndicatorEl) {
      levelIndicatorEl.textContent = `Level ${state.level}/${MAX_LEVEL}`;
    }
  }

  function triggerRestartButtonFlash() {
    if (!restartBtnEl) {
      return;
    }
    restartBtnEl.classList.remove('is-triggered');
    void restartBtnEl.offsetWidth;
    restartBtnEl.classList.add('is-triggered');
    window.clearTimeout(restartButtonTimer);
    restartButtonTimer = window.setTimeout(() => {
      restartBtnEl.classList.remove('is-triggered');
    }, 220);
  }

  function restartGame() {
    state.elapsedTime = 0;
    state.restartPulse = 1;
    state.capstans = INITIAL_CAPSTANS.map((item) => ({ ...item }));
    updateHud();
    triggerRestartButtonFlash();
  }

  // Pre-render the weathered conservatory stone walkway and brass floor trim once.
  function createWalkwayLayer() {
    const offscreen = document.createElement('canvas');
    offscreen.width = CANVAS_WIDTH;
    offscreen.height = ZONES.walkway.h;
    const octx = offscreen.getContext('2d');
    const rng = createRng(1225);
    const w = offscreen.width;
    const h = offscreen.height;

    // Base weathered stone fill.
    octx.fillStyle = COLORS.stoneBase;
    octx.fillRect(0, 0, w, h);

    // Subtle vertical tonal falloff so the walkway feels slightly crowned under glass light.
    const crownGrad = octx.createLinearGradient(0, 0, 0, h);
    crownGrad.addColorStop(0, 'rgba(12, 18, 15, 0.34)');
    crownGrad.addColorStop(0.14, 'rgba(54, 68, 59, 0.14)');
    crownGrad.addColorStop(0.5, 'rgba(66, 80, 71, 0.16)');
    crownGrad.addColorStop(0.86, 'rgba(48, 60, 52, 0.1)');
    crownGrad.addColorStop(1, 'rgba(10, 16, 13, 0.38)');
    octx.fillStyle = crownGrad;
    octx.fillRect(0, 0, w, h);

    // Running-bond conservatory stone tiles.
    const rowHeight = 40;
    const tileWidth = 60;
    const rows = Math.ceil(h / rowHeight);

    for (let r = 0; r < rows; r += 1) {
      const y = r * rowHeight;
      const offsetX = r % 2 === 1 ? -tileWidth / 2 : 0;
      const cols = Math.ceil((w + tileWidth) / tileWidth);

      for (let c = 0; c < cols; c += 1) {
        const x = offsetX + c * tileWidth;
        const shade = (rng() - 0.5) * 18;
        const red = clamp(Math.round(42 + shade * 0.85), 26, 62);
        const green = clamp(Math.round(51 + shade), 34, 72);
        const blue = clamp(Math.round(45 + shade * 0.85), 30, 65);

        octx.fillStyle = `rgb(${red}, ${green}, ${blue})`;
        octx.fillRect(x + 1, y + 1, tileWidth - 2, rowHeight - 2);

        // Top-left worn bevel highlight.
        octx.fillStyle = `rgba(218, 224, 210, ${0.03 + rng() * 0.035})`;
        octx.fillRect(x + 1, y + 1, tileWidth - 2, 2);
        octx.fillRect(x + 1, y + 1, 2, rowHeight - 2);

        // Bottom-right mortar shadow.
        octx.fillStyle = 'rgba(10, 14, 12, 0.36)';
        octx.fillRect(x + 1, y + rowHeight - 2, tileWidth - 2, 1);
        octx.fillRect(x + tileWidth - 2, y + 1, 1, rowHeight - 2);

        // Occasional fine hairline cracks.
        if (rng() > 0.72) {
          octx.strokeStyle = 'rgba(16, 22, 18, 0.42)';
          octx.lineWidth = 0.85;
          octx.beginPath();
          const cx = x + 10 + rng() * (tileWidth - 20);
          const cy = y + 8 + rng() * (rowHeight - 16);
          octx.moveTo(cx, cy);
          octx.lineTo(cx + (rng() - 0.5) * 18, cy + (rng() - 0.5) * 14);
          if (rng() > 0.45) {
            octx.lineTo(cx + (rng() - 0.5) * 28, cy + (rng() - 0.5) * 22);
          }
          octx.stroke();
        }

        // Subtle weathering flecks & moss near canal edges.
        const edgeProximity = r === 0 || r === rows - 1 ? 7 : 3;
        for (let f = 0; f < edgeProximity; f += 1) {
          const fx = x + 3 + rng() * (tileWidth - 6);
          const fy = y + 3 + rng() * (rowHeight - 6);
          const radius = 0.6 + rng() * 1.4;
          const isMoss = (r === 0 || r === rows - 1) && rng() > 0.5;
          octx.fillStyle = isMoss
            ? `rgba(60, 96, 68, ${0.14 + rng() * 0.16})`
            : `rgba(18, 24, 20, ${0.12 + rng() * 0.14})`;
          octx.beginPath();
          octx.arc(fx, fy, radius, 0, Math.PI * 2);
          octx.fill();
        }
      }
    }

    // Center inlay runner strip hinting at the conservatory promenade axis.
    octx.fillStyle = 'rgba(19, 28, 23, 0.28)';
    octx.fillRect(0, h / 2 - 22, w, 44);
    octx.strokeStyle = 'rgba(185, 147, 70, 0.2)';
    octx.lineWidth = 1;
    octx.beginPath();
    octx.moveTo(0, h / 2 - 22);
    octx.lineTo(w, h / 2 - 22);
    octx.moveTo(0, h / 2 + 22);
    octx.lineTo(w, h / 2 + 22);
    octx.stroke();

    // Subtle brass center-axis diamonds every 120px to reinforce architectural rhythm.
    for (let x = 60; x < w; x += 120) {
      octx.save();
      octx.translate(x, h / 2);
      octx.rotate(Math.PI / 4);
      octx.fillStyle = 'rgba(185, 147, 70, 0.14)';
      octx.strokeStyle = 'rgba(227, 199, 130, 0.28)';
      octx.lineWidth = 0.8;
      octx.fillRect(-3.5, -3.5, 7, 7);
      octx.strokeRect(-3.5, -3.5, 7, 7);
      octx.restore();
    }

    // Vertical brass threshold line aligning with the x: 840 Extraction Docks.
    octx.save();
    octx.strokeStyle = 'rgba(227, 199, 130, 0.32)';
    octx.lineWidth = 1.5;
    octx.setLineDash([7, 7]);
    octx.beginPath();
    octx.moveTo(840, 14);
    octx.lineTo(840, h - 14);
    octx.stroke();
    octx.restore();

    // Heavy stone quay coping edges along the top and bottom canals.
    const drawBrassEdgeTrim = (isTop) => {
      const copingY = isTop ? 0 : h - 12;
      const trimY = isTop ? 12 : h - 18;
      const innerLineY = isTop ? 20 : h - 22;

      const stoneGrad = octx.createLinearGradient(0, copingY, 0, copingY + 12);
      if (isTop) {
        stoneGrad.addColorStop(0, '#465249');
        stoneGrad.addColorStop(0.5, '#333d36');
        stoneGrad.addColorStop(1, '#1d241f');
      } else {
        stoneGrad.addColorStop(0, '#1d241f');
        stoneGrad.addColorStop(0.5, '#333d36');
        stoneGrad.addColorStop(1, '#465249');
      }
      octx.fillStyle = stoneGrad;
      octx.fillRect(0, copingY, w, 12);

      // Coping stone seam joints.
      octx.strokeStyle = 'rgba(12, 16, 13, 0.6)';
      octx.lineWidth = 1;
      for (let x = 0; x < w; x += 60) {
        octx.beginPath();
        octx.moveTo(x + 0.5, copingY);
        octx.lineTo(x + 0.5, copingY + 12);
        octx.stroke();
      }

      // Main antique brass inlaid rail strip.
      const brassGrad = octx.createLinearGradient(0, trimY, 0, trimY + 6);
      brassGrad.addColorStop(0, '#785a24');
      brassGrad.addColorStop(0.35, '#dfc179');
      brassGrad.addColorStop(0.65, '#b68f43');
      brassGrad.addColorStop(1, '#684d1d');
      octx.fillStyle = brassGrad;
      octx.fillRect(0, trimY, w, 6);

      // Secondary inner hairline brass trim.
      octx.fillStyle = 'rgba(227, 199, 130, 0.42)';
      octx.fillRect(0, innerLineY, w, 1.5);

      // Brass rivet studs spaced evenly along the rail.
      const rivetY = trimY + 3;
      for (let x = 20; x < w; x += 40) {
        octx.fillStyle = '#3c2b0f';
        octx.beginPath();
        octx.arc(x, rivetY, 1.8, 0, Math.PI * 2);
        octx.fill();

        octx.fillStyle = '#f1daa0';
        octx.beginPath();
        octx.arc(x - 0.35, rivetY - 0.35, 1.05, 0, Math.PI * 2);
        octx.fill();
      }

      // Engraved rail seam ticks at each 120px structural bay.
      octx.strokeStyle = 'rgba(54, 38, 12, 0.65)';
      octx.lineWidth = 1;
      for (let x = 120; x < w; x += 120) {
        octx.beginPath();
        octx.moveTo(x + 0.5, trimY);
        octx.lineTo(x + 0.5, trimY + 6);
        octx.stroke();
      }
    };

    drawBrassEdgeTrim(true);
    drawBrassEdgeTrim(false);

    // Subtle alignment guide arcs on the walkway beneath each capstan mount.
    INITIAL_CAPSTANS.forEach((cap) => {
      const localY = cap.y - ZONES.walkway.y;
      octx.save();
      octx.strokeStyle = 'rgba(227, 199, 130, 0.24)';
      octx.lineWidth = 1;
      octx.beginPath();
      octx.arc(cap.x, localY, cap.plinthRadius + 8, 0.14 * Math.PI, 0.86 * Math.PI);
      octx.stroke();

      // Tiny recessed brass collar tick pointing straight down toward the walkway center.
      octx.beginPath();
      octx.moveTo(cap.x, localY + cap.plinthRadius + 8);
      octx.lineTo(cap.x, localY + cap.plinthRadius + 15);
      octx.stroke();
      octx.restore();
    });

    // Dark side boundary shadows tying walkway to the frame.
    const leftShadow = octx.createLinearGradient(0, 0, 18, 0);
    leftShadow.addColorStop(0, 'rgba(6, 12, 9, 0.5)');
    leftShadow.addColorStop(1, 'rgba(6, 12, 9, 0)');
    octx.fillStyle = leftShadow;
    octx.fillRect(0, 0, 18, h);

    const rightShadow = octx.createLinearGradient(w - 18, 0, w, 0);
    rightShadow.addColorStop(0, 'rgba(6, 12, 9, 0)');
    rightShadow.addColorStop(1, 'rgba(6, 12, 9, 0.5)');
    octx.fillStyle = rightShadow;
    octx.fillRect(w - 18, 0, 18, h);

    return offscreen;
  }

  // Pre-render the faint glasshouse ironwork roof grid overlay once.
  function createIronworkOverlay() {
    const offscreen = document.createElement('canvas');
    offscreen.width = CANVAS_WIDTH;
    offscreen.height = CANVAS_HEIGHT;
    const octx = offscreen.getContext('2d');

    // Fine secondary glass-pane glazing grid (60x60).
    octx.strokeStyle = 'rgba(202, 224, 212, 0.05)';
    octx.lineWidth = 1;
    octx.beginPath();
    for (let x = 60; x < CANVAS_WIDTH; x += 60) {
      octx.moveTo(x + 0.5, 0);
      octx.lineTo(x + 0.5, CANVAS_HEIGHT);
    }
    for (let y = 60; y < CANVAS_HEIGHT; y += 60) {
      octx.moveTo(0, y + 0.5);
      octx.lineTo(CANVAS_WIDTH, y + 0.5);
    }
    octx.stroke();

    // Primary Victorian ironwork structural mullions (every 120px) and transoms.
    octx.strokeStyle = 'rgba(12, 22, 18, 0.28)';
    octx.lineWidth = 3;
    octx.beginPath();
    for (let x = 120; x < CANVAS_WIDTH; x += 120) {
      octx.moveTo(x, 0);
      octx.lineTo(x, CANVAS_HEIGHT);
    }
    [90, 180, 300, 420, 510].forEach((y) => {
      octx.moveTo(0, y);
      octx.lineTo(CANVAS_WIDTH, y);
    });
    octx.stroke();

    // Delicate metallic rim highlight along the ironwork ribs.
    octx.strokeStyle = 'rgba(227, 210, 162, 0.075)';
    octx.lineWidth = 1;
    octx.beginPath();
    for (let x = 120; x < CANVAS_WIDTH; x += 120) {
      octx.moveTo(x - 1, 0);
      octx.lineTo(x - 1, CANVAS_HEIGHT);
    }
    [90, 300, 510].forEach((y) => {
      octx.moveTo(0, y - 1);
      octx.lineTo(CANVAS_WIDTH, y - 1);
    });
    octx.stroke();

    // Diagonal conservatory glasshouse ridge sheen bands (very faint).
    octx.save();
    octx.globalAlpha = 0.045;
    octx.fillStyle = '#e7f2e8';
    const bands = [
      { x: 110, w: 90 },
      { x: 430, w: 130 },
      { x: 760, w: 70 }
    ];
    bands.forEach((band) => {
      octx.beginPath();
      octx.moveTo(band.x, 0);
      octx.lineTo(band.x + band.w, 0);
      octx.lineTo(band.x + band.w - 170, CANVAS_HEIGHT);
      octx.lineTo(band.x - 170, CANVAS_HEIGHT);
      octx.closePath();
      octx.fill();
    });
    octx.restore();

    // Subtle riveted rosette bosses where major roof ribs intersect.
    for (let x = 120; x < CANVAS_WIDTH; x += 120) {
      [90, 300, 510].forEach((y) => {
        octx.fillStyle = 'rgba(24, 38, 30, 0.34)';
        octx.beginPath();
        octx.arc(x, y, 3.2, 0, Math.PI * 2);
        octx.fill();

        octx.strokeStyle = 'rgba(227, 199, 130, 0.14)';
        octx.lineWidth = 0.8;
        octx.stroke();
      });
    }

    // Faint arched corner spandrels framing the glasshouse canopy.
    const drawCornerArch = (cx, cy, startAngle, endAngle) => {
      octx.strokeStyle = 'rgba(227, 199, 130, 0.1)';
      octx.lineWidth = 1.25;
      octx.beginPath();
      octx.arc(cx, cy, 42, startAngle, endAngle);
      octx.stroke();
    };
    drawCornerArch(0, 0, 0, Math.PI / 2);
    drawCornerArch(CANVAS_WIDTH, 0, Math.PI / 2, Math.PI);
    drawCornerArch(CANVAS_WIDTH, CANVAS_HEIGHT, Math.PI, Math.PI * 1.5);
    drawCornerArch(0, CANVAS_HEIGHT, Math.PI * 1.5, Math.PI * 2);

    // Subtle perimeter vignette inside the glasshouse frame.
    const vignette = octx.createRadialGradient(
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      Math.min(CANVAS_WIDTH, CANVAS_HEIGHT) * 0.42,
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      CANVAS_WIDTH * 0.62
    );
    vignette.addColorStop(0, 'rgba(6, 12, 9, 0)');
    vignette.addColorStop(1, 'rgba(5, 11, 8, 0.34)');
    octx.fillStyle = vignette;
    octx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    return offscreen;
  }

  function renderCanal(zone, specks, isTop, time) {
    // Base deep teal canal fill.
    ctx.fillStyle = COLORS.waterBase;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);

    // Subtle depth gradient darker toward the walls and lighter down the channel center.
    const waterGrad = ctx.createLinearGradient(0, zone.y, 0, zone.y + zone.h);
    waterGrad.addColorStop(0, 'rgba(7, 22, 22, 0.56)');
    waterGrad.addColorStop(0.22, 'rgba(21, 59, 58, 0.0)');
    waterGrad.addColorStop(0.5, 'rgba(52, 118, 112, 0.2)');
    waterGrad.addColorStop(0.78, 'rgba(21, 59, 58, 0.0)');
    waterGrad.addColorStop(1, 'rgba(7, 22, 22, 0.58)');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);

    // Animated longitudinal current ribbons flowing toward the extraction dock (left -> right).
    ctx.save();
    ctx.beginPath();
    ctx.rect(zone.x, zone.y, zone.w, zone.h);
    ctx.clip();

    const ribbonCount = 5;
    for (let i = 0; i < ribbonCount; i += 1) {
      const baseY = zone.y + 28 + i * ((zone.h - 56) / (ribbonCount - 1));
      const drift = time * (16 + i * 2.5);
      const amp = 3.2 + (i % 2) * 1.4;
      const freq = 0.014 + (i % 3) * 0.002;

      ctx.strokeStyle = i % 2 === 0
        ? 'rgba(116, 186, 178, 0.085)'
        : 'rgba(10, 32, 31, 0.2)';
      ctx.lineWidth = i % 2 === 0 ? 1.6 : 2.4;
      ctx.beginPath();
      for (let x = 0; x <= zone.w; x += 20) {
        const wy = baseY + Math.sin(x * freq - drift * 0.08 + i * 1.3) * amp;
        if (x === 0) {
          ctx.moveTo(x, wy);
        } else {
          ctx.lineTo(x, wy);
        }
      }
      ctx.stroke();
    }

    // Subtle drifting light glints on the canal surface.
    for (let i = 0; i < specks.length; i += 1) {
      const speck = specks[i];
      const wrappedX = ((speck.x + time * speck.speed) % (zone.w + 60)) - 30;
      const shimmer = 0.55 + 0.45 * Math.sin(time * 2.1 + speck.phase);
      const yOffset = Math.sin(time * 1.1 + speck.phase) * 1.8;

      ctx.strokeStyle = `rgba(176, 224, 214, ${speck.alpha * shimmer})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(wrappedX, speck.y + yOffset);
      ctx.lineTo(wrappedX + speck.length, speck.y + yOffset);
      ctx.stroke();
    }

    // Gentle shoreline lap highlight against the stone walkway edge.
    const shoreY = isTop ? zone.y + zone.h - 4 : zone.y + 4;
    ctx.strokeStyle = 'rgba(164, 214, 206, 0.16)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let x = 0; x <= zone.w; x += 16) {
      const lap = Math.sin(x * 0.045 - time * 1.9 + (isTop ? 0 : 2.1)) * 1.2;
      if (x === 0) {
        ctx.moveTo(x, shoreY + lap);
      } else {
        ctx.lineTo(x, shoreY + lap);
      }
    }
    ctx.stroke();

    // Soft cast shadow from the stone walkway onto the adjacent canal water.
    const overhangY = isTop ? zone.y + zone.h - 16 : zone.y;
    const overhangGrad = ctx.createLinearGradient(
      0,
      isTop ? zone.y + zone.h : zone.y,
      0,
      isTop ? overhangY : zone.y + 16
    );
    overhangGrad.addColorStop(0, 'rgba(6, 16, 15, 0.55)');
    overhangGrad.addColorStop(1, 'rgba(6, 16, 15, 0)');
    ctx.fillStyle = overhangGrad;
    ctx.fillRect(zone.x, overhangY, zone.w, 16);

    ctx.restore();
  }

  function renderExtractionDock(dock, isActive, label, sublabel, time) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(dock.x, dock.y, dock.w, dock.h);
    ctx.clip();

    // Recessed warm-emerald berth tint.
    const bayAlpha = isActive ? 0.22 + 0.04 * Math.sin(time * 2.2) : 0.09;
    const bayGrad = ctx.createLinearGradient(dock.x, 0, dock.x + dock.w, 0);
    bayGrad.addColorStop(0, `rgba(227, 199, 130, ${bayAlpha * 0.45})`);
    bayGrad.addColorStop(0.6, `rgba(38, 96, 86, ${isActive ? 0.28 : 0.14})`);
    bayGrad.addColorStop(1, `rgba(227, 199, 130, ${bayAlpha * 0.65})`);
    ctx.fillStyle = bayGrad;
    ctx.fillRect(dock.x, dock.y, dock.w, dock.h);

    // Faint diagonal hatched mooring pattern inside the berth.
    ctx.strokeStyle = isActive
      ? 'rgba(227, 199, 130, 0.09)'
      : 'rgba(182, 200, 190, 0.045)';
    ctx.lineWidth = 6;
    for (let offset = -dock.h; offset < dock.w + dock.h; offset += 24) {
      ctx.beginPath();
      ctx.moveTo(dock.x + offset, dock.y);
      ctx.lineTo(dock.x + offset - 50, dock.y + dock.h);
      ctx.stroke();
    }

    // Threshold warning stripe bar along x = 840.
    const stripeX = dock.x;
    ctx.fillStyle = isActive ? 'rgba(24, 34, 28, 0.6)' : 'rgba(20, 30, 26, 0.42)';
    ctx.fillRect(stripeX, dock.y, 10, dock.h);

    ctx.fillStyle = isActive
      ? 'rgba(227, 199, 130, 0.72)'
      : 'rgba(155, 168, 152, 0.34)';
    for (let sy = dock.y - 12; sy < dock.y + dock.h + 12; sy += 20) {
      ctx.beginPath();
      ctx.moveTo(stripeX, sy);
      ctx.lineTo(stripeX + 10, sy + 6);
      ctx.lineTo(stripeX + 10, sy + 15);
      ctx.lineTo(stripeX, sy + 9);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp brass perimeter boundary lines.
    ctx.strokeStyle = isActive
      ? 'rgba(227, 199, 130, 0.76)'
      : 'rgba(185, 147, 70, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(dock.x + 1, dock.y + 1, dock.w - 2, dock.h - 2);

    // Inner dashed berth guide box.
    ctx.save();
    ctx.strokeStyle = isActive
      ? 'rgba(227, 199, 130, 0.4)'
      : 'rgba(168, 192, 182, 0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(dock.x + 16, dock.y + 14, dock.w - 34, dock.h - 28);
    ctx.restore();

    // Drifting chevron arrows indicating extraction direction.
    const chevronCenterY = dock.y + dock.h / 2 + 2;
    for (let c = 0; c < 3; c += 1) {
      const progress = ((time * 0.55 + c * 0.33) % 1);
      const cx = dock.x + 28 + progress * 56;
      const fade = Math.sin(progress * Math.PI);
      const alpha = isActive ? 0.55 * fade : 0.2 * fade;

      ctx.strokeStyle = isActive
        ? `rgba(227, 199, 130, ${alpha})`
        : `rgba(176, 198, 188, ${alpha})`;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 7, chevronCenterY - 12);
      ctx.lineTo(cx + 5, chevronCenterY);
      ctx.lineTo(cx - 7, chevronCenterY + 12);
      ctx.stroke();
    }

    // Timber & brass dock fender strip on the far-right wall (x: 948..960).
    const fenderX = dock.x + dock.w - 12;
    ctx.fillStyle = isActive ? '#3d2c1d' : '#2a2b27';
    ctx.fillRect(fenderX, dock.y + 8, 12, dock.h - 16);
    ctx.strokeStyle = isActive ? 'rgba(227, 199, 130, 0.52)' : 'rgba(155, 168, 152, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(fenderX + 0.5, dock.y + 8.5, 11, dock.h - 17);

    // Pair of brass mooring bollards on the fender edge.
    const bollardYs = [dock.y + 32, dock.y + dock.h - 32];
    bollardYs.forEach((by) => {
      ctx.fillStyle = isActive ? '#b99346' : '#657168';
      ctx.beginPath();
      ctx.arc(fenderX + 6, by, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isActive ? '#f2da9d' : '#96a59a';
      ctx.beginPath();
      ctx.arc(fenderX + 5, by - 1, 1.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Subtle status indicator pip at top-left of the dock.
    const pipX = dock.x + 22;
    const pipY = dock.y + 22;
    const pipGlow = isActive ? 0.65 + 0.35 * Math.sin(time * 3.1) : 0.35;
    if (isActive) {
      ctx.fillStyle = `rgba(227, 199, 130, ${0.22 * pipGlow})`;
      ctx.beginPath();
      ctx.arc(pipX, pipY, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = isActive
      ? `rgba(242, 214, 136, ${pipGlow})`
      : 'rgba(130, 152, 142, 0.5)';
    ctx.beginPath();
    ctx.arc(pipX, pipY, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Engraved dock labels.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 10px "Consolas", "Courier New", monospace';
    ctx.fillStyle = isActive
      ? 'rgba(237, 224, 184, 0.9)'
      : 'rgba(170, 190, 180, 0.5)';
    ctx.fillText(label, dock.x + 58, dock.y + 38);

    ctx.font = '500 9px "Consolas", "Courier New", monospace';
    ctx.fillStyle = isActive
      ? 'rgba(227, 199, 130, 0.72)'
      : 'rgba(148, 170, 160, 0.4)';
    ctx.fillText(sublabel, dock.x + 58, dock.y + dock.h - 28);

    ctx.restore();
  }

  function drawPressedFern(radius) {
    ctx.save();
    ctx.strokeStyle = COLORS.floraGold;
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';

    // Central curved stem.
    ctx.beginPath();
    ctx.moveTo(0, radius * 0.62);
    ctx.quadraticCurveTo(-2, 0, 1.5, -radius * 0.62);
    ctx.stroke();

    // Paired pressed fern leaflets tapering upward.
    const pairs = 5;
    for (let i = 0; i < pairs; i += 1) {
      const t = i / (pairs - 1);
      const y = radius * 0.36 - t * (radius * 0.78);
      const leafLen = (1 - t * 0.52) * radius * 0.48;
      const leafWidth = 2.6 - t * 0.8;

      [-1, 1].forEach((side) => {
        ctx.save();
        ctx.translate(side * 0.5, y);
        ctx.rotate(side * (-0.52 + t * 0.08));
        ctx.fillStyle = i % 2 === 0
          ? 'rgba(138, 176, 142, 0.76)'
          : 'rgba(116, 154, 122, 0.68)';
        ctx.beginPath();
        ctx.ellipse(side * leafLen * 0.55, 0, leafLen * 0.56, leafWidth, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }

    // Top frond tip.
    ctx.fillStyle = 'rgba(214, 198, 134, 0.82)';
    ctx.beginPath();
    ctx.ellipse(1.5, -radius * 0.64, 2, 3.8, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPressedBlossom(radius) {
    ctx.save();
    const petalCount = 6;
    const petalDist = radius * 0.34;

    // Outer muted botanical petals.
    for (let i = 0; i < petalCount; i += 1) {
      const angle = (i * Math.PI * 2) / petalCount - Math.PI / 2;
      ctx.save();
      ctx.rotate(angle);
      ctx.fillStyle = i % 2 === 0
        ? 'rgba(216, 212, 190, 0.78)'
        : 'rgba(166, 192, 168, 0.74)';
      ctx.strokeStyle = 'rgba(207, 177, 106, 0.55)';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.ellipse(0, -petalDist, 3.6, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Delicate central petal vein.
      ctx.strokeStyle = 'rgba(62, 86, 68, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, -petalDist + 4.5);
      ctx.lineTo(0, -petalDist - 3.5);
      ctx.stroke();
      ctx.restore();
    }

    // Golden stamen core.
    ctx.fillStyle = '#d9ba6d';
    ctx.beginPath();
    ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#334237';
    ctx.beginPath();
    ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function renderCapstan(capstan, time, restartPulse) {
    const { x, y, plinthRadius, discRadius, angle, flora, numeral } = capstan;

    ctx.save();
    ctx.translate(x, y);

    // Optional expanding golden shimmer ring when Restart (R) is triggered.
    if (restartPulse > 0.01) {
      const progress = 1 - restartPulse;
      const ringRadius = plinthRadius + 4 + progress * 28;
      ctx.strokeStyle = `rgba(227, 199, 130, ${restartPulse * 0.68})`;
      ctx.lineWidth = 2 * restartPulse + 0.5;
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Grounded contact drop shadow on the stone tiles.
    ctx.fillStyle = 'rgba(6, 12, 9, 0.52)';
    ctx.beginPath();
    ctx.arc(2.5, 5, plinthRadius + 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Base dark-stone mounting flange.
    ctx.fillStyle = '#202924';
    ctx.beginPath();
    ctx.arc(0, 0, plinthRadius, 0, Math.PI * 2);
    ctx.fill();

    // Outer stepped antique brass bezel ring.
    const rimGrad = ctx.createLinearGradient(-plinthRadius, -plinthRadius, plinthRadius, plinthRadius);
    rimGrad.addColorStop(0, '#edd495');
    rimGrad.addColorStop(0.4, '#b89246');
    rimGrad.addColorStop(0.75, '#735622');
    rimGrad.addColorStop(1, '#cfb069');
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, plinthRadius - 2, 0, Math.PI * 2);
    ctx.stroke();

    // Emerald enamel recessed collar.
    ctx.fillStyle = COLORS.emeraldDark;
    ctx.beginPath();
    ctx.arc(0, 0, plinthRadius - 4, 0, Math.PI * 2);
    ctx.fill();

    // 8 perimeter brass anchor bolts.
    for (let i = 0; i < 8; i += 1) {
      const boltAngle = (i * Math.PI * 2) / 8 + Math.PI / 8;
      const bx = Math.cos(boltAngle) * (plinthRadius - 6.5);
      const by = Math.sin(boltAngle) * (plinthRadius - 6.5);
      ctx.fillStyle = '#3d2c11';
      ctx.beginPath();
      ctx.arc(bx, by, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ead08f';
      ctx.beginPath();
      ctx.arc(bx - 0.35, by - 0.35, 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pressed-flora herbarium glass specimen chamber.
    const chamberGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, discRadius);
    chamberGrad.addColorStop(0, '#2a3d31');
    chamberGrad.addColorStop(0.72, COLORS.vellumDark);
    chamberGrad.addColorStop(1, '#101813');
    ctx.fillStyle = chamberGrad;
    ctx.beginPath();
    ctx.arc(0, 0, discRadius, 0, Math.PI * 2);
    ctx.fill();

    // Delicate inner brass dial ring + 12 compass graduations.
    ctx.strokeStyle = 'rgba(227, 199, 130, 0.56)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, discRadius - 0.8, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 12; i += 1) {
      const tickAngle = (i * Math.PI * 2) / 12;
      const innerR = i % 3 === 0 ? discRadius - 4.5 : discRadius - 2.8;
      ctx.beginPath();
      ctx.moveTo(Math.cos(tickAngle) * innerR, Math.sin(tickAngle) * innerR);
      ctx.lineTo(Math.cos(tickAngle) * (discRadius - 0.8), Math.sin(tickAngle) * (discRadius - 0.8));
      ctx.stroke();
    }

    // Pressed-flora botanical emblem sealed under the glass dome.
    if (flora === 'fern') {
      drawPressedFern(discRadius - 2);
    } else {
      drawPressedBlossom(discRadius - 2);
    }

    // Four radial vintage brass capstan turn-arms (spokes + turned knobs).
    ctx.save();
    ctx.rotate(angle);
    const spokeOuter = plinthRadius + 4;
    for (let i = 0; i < 4; i += 1) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);

      // Spoke shadow.
      ctx.fillStyle = 'rgba(8, 12, 10, 0.45)';
      ctx.fillRect(discRadius - 2, -1, spokeOuter - discRadius + 1, 4.5);

      // Turned brass bar.
      const barGrad = ctx.createLinearGradient(0, -2.5, 0, 2.5);
      barGrad.addColorStop(0, '#f0d796');
      barGrad.addColorStop(0.55, '#b68e42');
      barGrad.addColorStop(1, '#684c1b');
      ctx.fillStyle = barGrad;
      ctx.fillRect(discRadius - 3, -2.2, spokeOuter - discRadius + 2, 4.4);

      // Outer rounded grip knob.
      ctx.fillStyle = '#d9b96f';
      ctx.strokeStyle = '#4f3813';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(spokeOuter, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8e6b4';
      ctx.beginPath();
      ctx.arc(spokeOuter - 0.8, -0.9, 1.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();

    // Subtle glass dome specular arc.
    const sheenAlpha = 0.2 + 0.05 * Math.sin(time * 1.4 + (flora === 'fern' ? 0 : 1.8));
    ctx.strokeStyle = `rgba(232, 246, 236, ${sheenAlpha})`;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, discRadius - 4.2, -Math.PI * 0.82, -Math.PI * 0.34);
    ctx.stroke();

    // Tiny engraved Roman numeral brass plaque directly beneath the pedestal edge.
    ctx.fillStyle = 'rgba(14, 24, 18, 0.82)';
    ctx.strokeStyle = 'rgba(227, 199, 130, 0.52)';
    ctx.lineWidth = 0.9;
    ctx.fillRect(-11, plinthRadius - 3, 22, 11);
    ctx.strokeRect(-11, plinthRadius - 3, 22, 11);

    ctx.font = '700 8px "Georgia", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ebd292';
    ctx.fillText(numeral, 0, plinthRadius + 2.8);

    ctx.restore();
  }

  function update(dt) {
    state.dt = dt;
    state.elapsedTime += dt;

    if (state.restartPulse > 0) {
      state.restartPulse = Math.max(0, state.restartPulse - dt * 2.2);
    }
  }

  function render() {
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Zone 1: Top Canal Waterway (y: 0 to 180) + Extraction Dock (x: 840 to 960).
    renderCanal(ZONES.topCanal, waterAmbient.top, true, state.elapsedTime);
    renderExtractionDock(ZONES.topDock, true, 'EXTRACTION', 'DOCK I · ACTIVE', state.elapsedTime);

    // Zone 3: Bottom Canal Waterway (y: 420 to 600) + Second Extraction Dock (x: 840 to 960).
    renderCanal(ZONES.bottomCanal, waterAmbient.bottom, false, state.elapsedTime);
    renderExtractionDock(ZONES.bottomDock, state.level >= 2, 'EXTRACTION', 'DOCK II · LV 2+', state.elapsedTime);

    // Zone 2: Central Stone Walkway (y: 180 to 420) with brass floor trim.
    ctx.drawImage(staticWalkwayCanvas, ZONES.walkway.x, ZONES.walkway.y);

    // Circular Pressed-Flora Capstan pedestals at (300, 215) and (640, 215).
    for (let i = 0; i < state.capstans.length; i += 1) {
      renderCapstan(state.capstans[i], state.elapsedTime, state.restartPulse);
    }

    // Subtle glasshouse ironwork grid overlay across the full conservatory canvas.
    ctx.drawImage(staticIronworkCanvas, 0, 0);
  }

  function gameLoop(timestamp) {
    if (state.lastTimestamp === 0) {
      state.lastTimestamp = timestamp;
    }

    const rawDt = (timestamp - state.lastTimestamp) / 1000;
    state.lastTimestamp = timestamp;
    const dt = clamp(rawDt, 0, MAX_DT);

    update(dt);
    render();

    state.rafId = window.requestAnimationFrame(gameLoop);
  }

  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    const key = event.key.toLowerCase();
    state.keys.add(key);

    if (
      key === 'arrowup' ||
      key === 'arrowdown' ||
      key === 'arrowleft' ||
      key === 'arrowright' ||
      key === ' '
    ) {
      event.preventDefault();
    }

    if ((event.code === 'KeyR' || key === 'r') && !event.repeat) {
      restartGame();
    }
  }

  function onKeyUp(event) {
    state.keys.delete(event.key.toLowerCase());
  }

  function onWindowBlur() {
    state.keys.clear();
  }

  function init() {
    staticWalkwayCanvas = createWalkwayLayer();
    staticIronworkCanvas = createIronworkOverlay();

    updateHud();

    if (restartBtnEl) {
      restartBtnEl.addEventListener('click', () => {
        restartGame();
        restartBtnEl.blur();
      });
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    // Paint initial frame immediately and begin requestAnimationFrame loop.
    render();
    state.rafId = window.requestAnimationFrame(gameLoop);
  }

  init();
})();
