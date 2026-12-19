(() => {
  'use strict';

  // ===== DOM References =====
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const scoreValueEl = document.getElementById('scoreValue');
  const highScoreValueEl = document.getElementById('highScoreValue');
  const speedValueEl = document.getElementById('speedValue');

  const startScreen = document.getElementById('startScreen');
  const startHighScoreEl = document.getElementById('startHighScore');
  const startBtn = document.getElementById('startBtn');

  const pauseScreen = document.getElementById('pauseScreen');
  const pauseBtn = document.getElementById('pauseBtn');
  const pauseIcon = document.getElementById('pauseIcon');
  const playIcon = document.getElementById('playIcon');
  const resumeBtn = document.getElementById('resumeBtn');
  const pauseRestartBtn = document.getElementById('pauseRestartBtn');

  const gameOverScreen = document.getElementById('gameOverScreen');
  const newRecordBadge = document.getElementById('newRecordBadge');
  const finalScoreEl = document.getElementById('finalScore');
  const finalHighScoreEl = document.getElementById('finalHighScore');
  const finalDodgedEl = document.getElementById('finalDodged');
  const finalNearMissesEl = document.getElementById('finalNearMisses');
  const restartBtn = document.getElementById('restartBtn');

  const muteBtn = document.getElementById('muteBtn');
  const soundOnIcon = document.getElementById('soundOnIcon');
  const soundOffIcon = document.getElementById('soundOffIcon');

  const touchControls = document.getElementById('touchControls');
  const leftBtn = document.getElementById('leftBtn');
  const rightBtn = document.getElementById('rightBtn');

  // ===== Constants =====
  const STORAGE_KEY = 'neon_drift_high_score_v1';
  const MUTE_KEY = 'neon_drift_muted_v1';
  const LANE_COUNT = 4;

  const ENEMY_PALETTES = [
    { name: 'crimson', body: '#2c1020', trim: '#ff3b6b', glow: 'rgba(255, 59, 107, 0.55)', glass: '#1a0a18', style: 'coupe' },
    { name: 'amber',   body: '#2a1f0e', trim: '#ffae2b', glow: 'rgba(255, 174, 43, 0.5)',  glass: '#181207', style: 'muscle' },
    { name: 'violet',  body: '#201033', trim: '#c04dff', glow: 'rgba(192, 77, 255, 0.55)', glass: '#120822', style: 'coupe' },
    { name: 'emerald', body: '#0d2922', trim: '#25f4a8', glow: 'rgba(37, 244, 168, 0.5)',  glass: '#061a16', style: 'van' },
    { name: 'sunset',  body: '#301414', trim: '#ff6a3d', glow: 'rgba(255, 106, 61, 0.52)', glass: '#1d0a0a', style: 'muscle' },
  ];

  // ===== Safe localStorage helpers =====
  function readStorage(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      // Ignore storage quota/privacy mode errors
    }
  }

  // ===== Web Audio Procedural Synth =====
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.engineOsc = null;
      this.engineSub = null;
      this.engineGain = null;
      this.muted = readStorage(MUTE_KEY, '0') === '1';
      this.updateMuteUI();
    }

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return true;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      try {
        this.ctx = new AudioCtx();
        return true;
      } catch {
        return false;
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      writeStorage(MUTE_KEY, this.muted ? '1' : '0');
      this.updateMuteUI();
      if (this.muted) {
        this.stopEngine();
      } else {
        this.ensure();
        if (state === 'playing') this.startEngine();
        this.playClick();
      }
    }

    updateMuteUI() {
      soundOnIcon.classList.toggle('hidden', this.muted);
      soundOffIcon.classList.toggle('hidden', !this.muted);
    }

    startEngine() {
      if (this.muted || !this.ensure() || this.engineOsc) return;
      const now = this.ctx.currentTime;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(220, now);

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.setValueAtTime(0.0001, now);
      this.engineGain.gain.exponentialRampToValueAtTime(0.045, now + 0.25);

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.setValueAtTime(62, now);

      this.engineSub = this.ctx.createOscillator();
      this.engineSub.type = 'triangle';
      this.engineSub.frequency.setValueAtTime(31, now);

      this.engineOsc.connect(filter);
      this.engineSub.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);

      this.engineFilter = filter;
      this.engineOsc.start(now);
      this.engineSub.start(now);
    }

    updateEngine(speedRatio, boosting) {
      if (!this.engineOsc || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const baseFreq = 58 + speedRatio * 72 + (boosting ? 24 : 0);
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.08);
      this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.08);
      this.engineFilter.frequency.setTargetAtTime(190 + speedRatio * 240 + (boosting ? 160 : 0), now, 0.08);
      this.engineGain.gain.setTargetAtTime(boosting ? 0.055 : 0.036, now, 0.08);
    }

    stopEngine() {
      if (!this.engineOsc) return;
      try {
        const now = this.ctx.currentTime;
        this.engineGain.gain.setTargetAtTime(0.0001, now, 0.05);
        this.engineOsc.stop(now + 0.16);
        this.engineSub.stop(now + 0.16);
      } catch {
        // Ignore already-stopped oscillators
      }
      this.engineOsc = null;
      this.engineSub = null;
      this.engineGain = null;
      this.engineFilter = null;
    }

    playClick() {
      if (this.muted || !this.ensure()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.06);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    }

    playNearMiss() {
      if (this.muted || !this.ensure()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.11);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    }

    playNewRecord() {
      if (this.muted || !this.ensure()) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const now = this.ctx.currentTime + idx * 0.075;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.3);
      });
    }

    playCrash() {
      this.stopEngine();
      if (this.muted || !this.ensure()) return;
      const now = this.ctx.currentTime;

      // Noise burst for crunch
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.42);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.4);
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.4);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.28, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.ctx.destination);
      noise.start(now);

      // Deep thump
      const thump = this.ctx.createOscillator();
      const thumpGain = this.ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(135, now);
      thump.frequency.exponentialRampToValueAtTime(32, now + 0.32);
      thumpGain.gain.setValueAtTime(0.32, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      thump.connect(thumpGain);
      thumpGain.connect(this.ctx.destination);
      thump.start(now);
      thump.stop(now + 0.35);
    }
  }

  const sound = new SoundEngine();

  // ===== Game State =====
  let state = 'start'; // 'start' | 'playing' | 'paused' | 'crashing' | 'gameover'
  let highScore = parseInt(readStorage(STORAGE_KEY, '0'), 10) || 0;
  let startingHighScore = highScore;
  let score = 0;
  let rawScore = 0;
  let carsDodged = 0;
  let nearMisses = 0;
  let newRecordTriggered = false;
  let crashTimer = 0;
  let hitstopTimer = 0;
  let shakeIntensity = 0;
  let flashAlpha = 0;

  let lastFrameTime = 0;
  let animTime = 0;
  let roadScroll = 0;
  let spawnTimer = 0.6;
  let baseSpeed = 360;
  let currentSpeed = 360;

  // Viewport & Road Geometry
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let dpr = 1;
  let roadX = 0;
  let roadW = 420;
  let laneW = 105;
  let shoulderW = 24;

  // Offscreen asphalt texture pattern
  let asphaltPattern = null;

  // Player entity
  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    width: 48,
    height: 86,
    tilt: 0,
    alive: true,
    exhaustTimer: 0,
    sparkTimer: 0,
  };

  // Collections
  const enemies = [];
  const particles = [];
  const floatTexts = [];
  const speedLines = [];
  const shockwaves = [];
  const sideBuildings = [];

  // Input State
  const input = {
    left: false,
    right: false,
    up: false,
    down: false,
  };
  const activeTouchPointers = {
    left: new Set(),
    right: new Set(),
  };

  // ===== Layout & Texture =====
  function createAsphaltPattern() {
    const tile = document.createElement('canvas');
    tile.width = 128;
    tile.height = 128;
    const tctx = tile.getContext('2d');
    tctx.fillStyle = '#0f1322';
    tctx.fillRect(0, 0, 128, 128);

    // Subtle aggregate grain for realistic asphalt feel
    for (let i = 0; i < 650; i++) {
      const x = Math.random() * 128;
      const y = Math.random() * 128;
      const size = Math.random() < 0.85 ? 1 : 2;
      const shade = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.22)';
      tctx.fillStyle = shade;
      tctx.fillRect(x, y, size, size);
    }
    asphaltPattern = ctx.createPattern(tile, 'repeat');
  }

  function initSideBuildings() {
    sideBuildings.length = 0;
    const count = 14;
    for (let i = 0; i < count; i++) {
      sideBuildings.push({
        side: i % 2 === 0 ? -1 : 1,
        y: (i / count) * (viewH + 320) - 160,
        h: 90 + Math.random() * 110,
        w: 44 + Math.random() * 58,
        hue: Math.random() < 0.55 ? '186' : '330',
        glow: 0.14 + Math.random() * 0.2,
      });
    }
  }

  function initSpeedLines() {
    speedLines.length = 0;
    for (let i = 0; i < 28; i++) {
      speedLines.push({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        len: 40 + Math.random() * 90,
        speedMul: 1.4 + Math.random() * 1.1,
        alpha: 0.08 + Math.random() * 0.18,
      });
    }
  }

  function shouldShowTouchControls() {
    const isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    return isTouch || viewW <= 720;
  }

  function updateTouchVisibility() {
    const show = shouldShowTouchControls() && state === 'playing';
    touchControls.classList.toggle('hidden', !show);
  }

  function resize() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Responsive road width keeping neon shoulders & outer ambiance visible
    const maxRoad = Math.min(540, viewW * 0.86);
    const minRoad = Math.min(280, viewW - 24);
    const prevRoadX = roadX;
    const prevRoadW = roadW || maxRoad;

    roadW = Math.max(minRoad, Math.min(maxRoad, viewW * (viewW < 640 ? 0.88 : 0.62)));
    roadX = (viewW - roadW) * 0.5;
    laneW = roadW / LANE_COUNT;
    shoulderW = Math.max(12, Math.min(26, roadW * 0.055));

    // Scale cars proportionally to lane width so proportions always look razor sharp
    player.width = Math.max(36, Math.min(52, laneW * 0.49));
    player.height = player.width * 1.82;

    if (prevRoadW > 0 && player.x !== 0) {
      const relX = (player.x - prevRoadX) / prevRoadW;
      player.x = roadX + Math.max(0.08, Math.min(0.92, relX)) * roadW;
    } else {
      player.x = roadX + laneW * 1.5;
    }
    player.y = clampPlayerY(player.y || getDefaultPlayerY());

    // Keep enemy cars aligned to their lanes on resize
    for (const e of enemies) {
      e.width = Math.max(34, Math.min(54, laneW * (e.style === 'van' ? 0.56 : 0.48)));
      e.height = e.width * (e.style === 'van' ? 2.08 : e.style === 'muscle' ? 1.86 : 1.78);
      e.x = laneCenter(e.lane);
    }

    initSideBuildings();
    initSpeedLines();
    updateTouchVisibility();
  }

  function laneCenter(laneIndex) {
    return roadX + laneW * (laneIndex + 0.5);
  }

  function getDefaultPlayerY() {
    const mobileLift = shouldShowTouchControls() ? 104 : 44;
    return Math.max(viewH * 0.58, viewH - player.height * 0.9 - mobileLift);
  }

  function clampPlayerY(y) {
    const minY = Math.max(120, viewH * 0.44);
    const maxY = viewH - player.height * 0.65 - (shouldShowTouchControls() ? 86 : 20);
    return Math.max(minY, Math.min(maxY, y));
  }

  // ===== UI Sync =====
  function syncScoreUI() {
    scoreValueEl.textContent = score.toLocaleString();
    highScoreValueEl.textContent = highScore.toLocaleString();
    startHighScoreEl.textContent = highScore.toLocaleString();
    speedValueEl.textContent = Math.round(currentSpeed * 0.36).toString();
  }

  function resetRun() {
    score = 0;
    rawScore = 0;
    carsDodged = 0;
    nearMisses = 0;
    startingHighScore = highScore;
    newRecordTriggered = false;
    crashTimer = 0;
    hitstopTimer = 0;
    shakeIntensity = 0;
    flashAlpha = 0;
    baseSpeed = 370;
    currentSpeed = 370;
    spawnTimer = 0.55;

    enemies.length = 0;
    particles.length = 0;
    floatTexts.length = 0;
    shockwaves.length = 0;

    player.x = laneCenter(2);
    player.y = getDefaultPlayerY();
    player.vx = 0;
    player.vy = 0;
    player.tilt = 0;
    player.alive = true;

    clearAllInputs();
    syncScoreUI();
  }

  function startGame() {
    sound.ensure();
    sound.playClick();
    resetRun();
    state = 'playing';

    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    pauseBtn.classList.remove('hidden');
    pauseIcon.classList.remove('hidden');
    playIcon.classList.add('hidden');

    updateTouchVisibility();
    sound.startEngine();
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      pauseScreen.classList.remove('hidden');
      pauseIcon.classList.add('hidden');
      playIcon.classList.remove('hidden');
      sound.stopEngine();
      clearAllInputs();
      updateTouchVisibility();
    } else if (state === 'paused') {
      state = 'playing';
      pauseScreen.classList.add('hidden');
      pauseIcon.classList.remove('hidden');
      playIcon.classList.add('hidden');
      lastFrameTime = performance.now();
      sound.startEngine();
      updateTouchVisibility();
    }
  }

  function showGameOver() {
    state = 'gameover';
    pauseBtn.classList.add('hidden');
    updateTouchVisibility();

    const isNewBest = score > 0 && newRecordTriggered;
    if (score > highScore) {
      highScore = score;
      writeStorage(STORAGE_KEY, highScore);
    }

    finalScoreEl.textContent = score.toLocaleString();
    finalHighScoreEl.textContent = highScore.toLocaleString();
    finalDodgedEl.textContent = carsDodged.toLocaleString();
    finalNearMissesEl.textContent = nearMisses.toLocaleString();
    newRecordBadge.classList.toggle('hidden', !isNewBest);

    syncScoreUI();
    gameOverScreen.classList.remove('hidden');
  }

  // ===== Spawner (Fair, Guaranteed Navigable Path) =====
  function spawnEnemyWave(isDemo = false) {
    const difficulty = Math.min(1, rawScore / 3500);
    const laneIndices = [0, 1, 2, 3];

    // Shuffle lanes
    for (let i = laneIndices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [laneIndices[i], laneIndices[j]] = [laneIndices[j], laneIndices[i]];
    }

    // Decide how many enemies to spawn in this wave (never block all 4 lanes!)
    let waveCount = 1;
    if (!isDemo) {
      const roll = Math.random();
      if (roll < 0.14 + difficulty * 0.24) waveCount = 3;
      else if (roll < 0.45 + difficulty * 0.34) waveCount = 2;
    } else if (Math.random() < 0.35) {
      waveCount = 2;
    }

    // Keep track of lanes that already have an enemy near the top spawn zone
    const minVerticalGap = Math.max(player.height * 2.55, 220 - difficulty * 28);
    const occupiedNearTop = new Set();
    for (const e of enemies) {
      if (e.y < minVerticalGap) {
        occupiedNearTop.add(e.lane);
      }
    }

    // Guarantee at least 1 lane stays free in the top band
    const maxAllowed = Math.max(0, LANE_COUNT - 1 - occupiedNearTop.size);
    const actualCount = Math.min(waveCount, maxAllowed);

    let spawned = 0;
    for (const lane of laneIndices) {
      if (spawned >= actualCount) break;
      if (occupiedNearTop.has(lane)) continue;

      const palette = ENEMY_PALETTES[Math.floor(Math.random() * ENEMY_PALETTES.length)];
      const width = Math.max(34, Math.min(54, laneW * (palette.style === 'van' ? 0.56 : 0.48)));
      const height = width * (palette.style === 'van' ? 2.08 : palette.style === 'muscle' ? 1.86 : 1.78);
      const laneSpeedFactor = 0.72 + Math.random() * 0.32;
      const staggerY = spawned * -(height * (0.28 + Math.random() * 0.65));

      enemies.push({
        lane,
        x: laneCenter(lane),
        y: -height * 0.75 + staggerY,
        width,
        height,
        speedFactor: laneSpeedFactor,
        // Relative speed: enemy travels slower than highway scroll so it flows down-screen smoothly
        ownSpeed: 95 + Math.random() * 75 + difficulty * 45,
        palette,
        style: palette.style,
        passed: false,
        nearMissed: false,
      });

      occupiedNearTop.add(lane);
      spawned++;
    }
  }

  // ===== Effects =====
  function spawnParticles(x, y, count, options) {
    for (let i = 0; i < count; i++) {
      const angle = options.angle !== undefined
        ? options.angle + (Math.random() - 0.5) * (options.spread || Math.PI * 2)
        : Math.random() * Math.PI * 2;
      const speed = (options.minSpeed || 40) + Math.random() * ((options.maxSpeed || 220) - (options.minSpeed || 40));
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: (options.minSize || 2) + Math.random() * ((options.maxSize || 5) - (options.minSize || 2)),
        color: options.colors[Math.floor(Math.random() * options.colors.length)],
        life: 0,
        maxLife: (options.minLife || 0.25) + Math.random() * ((options.maxLife || 0.65) - (options.minLife || 0.25)),
        gravity: options.gravity || 0,
      });
    }
  }

  function addFloatText(x, y, text, color) {
    floatTexts.push({
      x,
      y,
      vy: -68,
      text,
      color,
      life: 0,
      maxLife: 0.85,
    });
  }

  function triggerCrash(enemy) {
    player.alive = false;
    state = 'crashing';
    crashTimer = 0.92;
    hitstopTimer = 0.085;
    shakeIntensity = 18;
    flashAlpha = 0.55;
    sound.playCrash();

    const cx = (player.x + enemy.x) * 0.5;
    const cy = (player.y + enemy.y) * 0.5;

    shockwaves.push({ x: cx, y: cy, radius: 12, maxRadius: 155, life: 0, maxLife: 0.48, color: '#00f0ff' });
    shockwaves.push({ x: cx, y: cy, radius: 6, maxRadius: 110, life: 0, maxLife: 0.36, color: '#ff2d8b' });

    spawnParticles(cx, cy, 48, {
      minSpeed: 90,
      maxSpeed: 420,
      minSize: 2.5,
      maxSize: 6.5,
      minLife: 0.35,
      maxLife: 0.9,
      colors: ['#00f0ff', '#ff2d8b', '#ffd166', '#ffffff', enemy.palette.trim],
    });
    spawnParticles(player.x, player.y, 20, {
      minSpeed: 50,
      maxSpeed: 210,
      minSize: 5,
      maxSize: 12,
      minLife: 0.4,
      maxLife: 0.85,
      colors: ['rgba(255,140,80,0.85)', 'rgba(255,45,139,0.75)', 'rgba(80,95,120,0.7)'],
    });
  }

  // ===== Update Loop =====
  function update(dt) {
    animTime += dt;

    if (hitstopTimer > 0) {
      hitstopTimer -= dt;
      return;
    }

    if (shakeIntensity > 0) {
      shakeIntensity = Math.max(0, shakeIntensity - dt * 36);
    }
    if (flashAlpha > 0) {
      flashAlpha = Math.max(0, flashAlpha - dt * 1.9);
    }

    if (state === 'start') {
      // Lively cruise demo behind the start card
      currentSpeed = 290;
      roadScroll = (roadScroll + currentSpeed * dt) % 10000;
      player.x = roadX + roadW * 0.5 + Math.sin(animTime * 0.85) * (laneW * 0.72);
      player.tilt = Math.cos(animTime * 0.85) * 0.08;
      player.y = getDefaultPlayerY();
      updateBuildings(dt, currentSpeed);
      updateSpeedLines(dt, currentSpeed * 0.7);
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnEnemyWave(true);
        spawnTimer = 1.05 + Math.random() * 0.55;
      }
      updateDemoEnemies(dt);
      updateParticles(dt);
      return;
    }

    if (state === 'crashing') {
      crashTimer -= dt;
      const slowSpeed = currentSpeed * Math.max(0, crashTimer / 0.92) * 0.35;
      roadScroll = (roadScroll + slowSpeed * dt) % 10000;
      updateBuildings(dt, slowSpeed);
      updateParticles(dt);
      updateShockwaves(dt);
      updateFloatTexts(dt);
      if (crashTimer <= 0) {
        showGameOver();
      }
      return;
    }

    if (state !== 'playing') {
      return;
    }

    // Progressive speed curve based on score
    const difficulty = Math.min(1, rawScore / 4000);
    baseSpeed = 370 + Math.pow(difficulty, 0.88) * 430;
    const boostMod = input.up ? 1.24 : input.down ? 0.78 : 1.0;
    const targetSpeed = baseSpeed * boostMod;
    currentSpeed += (targetSpeed - currentSpeed) * Math.min(1, dt * 6.5);

    const speedRatio = Math.max(0, Math.min(1, (currentSpeed - 350) / 550));
    sound.updateEngine(speedRatio, input.up);

    // Score ticks smoothly with distance & speed
    rawScore += (currentSpeed * dt * 0.068) * (input.up ? 1.35 : 1.0);
    const newScore = Math.floor(rawScore);
    if (newScore !== score) {
      score = newScore;
      if (score > highScore) {
        if (!newRecordTriggered) {
          newRecordTriggered = true;
          if (startingHighScore > 0) {
            sound.playNewRecord();
            addFloatText(player.x, player.y - player.height * 0.65, 'NEW BEST!', '#ffd166');
          }
        }
        highScore = score;
        writeStorage(STORAGE_KEY, highScore);
      }
    }

    // Scroll world
    roadScroll = (roadScroll + currentSpeed * dt) % 10000;
    updateBuildings(dt, currentSpeed);
    updateSpeedLines(dt, currentSpeed);

    // Player Steering Physics (snappy & responsive)
    const steerDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const maxSteerSpeed = Math.max(300, Math.min(480, laneW * 4.15)) * (1 + difficulty * 0.22);
    const targetVx = steerDir * maxSteerSpeed;
    const accel = steerDir !== 0 ? 18 : 16;
    player.vx += (targetVx - player.vx) * Math.min(1, dt * accel);
    player.x += player.vx * dt;

    // Gentle forward/back adjustment on desktop
    const defaultY = getDefaultPlayerY();
    const targetY = input.up ? defaultY - 46 : input.down ? defaultY + 28 : defaultY;
    player.y += (clampPlayerY(targetY) - player.y) * Math.min(1, dt * 7);

    // Clamp to road guardrails with subtle spark feedback
    const minX = roadX + player.width * 0.5 + 8;
    const maxX = roadX + roadW - player.width * 0.5 - 8;
    if (player.x < minX) {
      player.x = minX;
      player.vx = Math.max(0, player.vx * -0.15);
      player.sparkTimer -= dt;
      if (player.sparkTimer <= 0) {
        spawnParticles(roadX + 3, player.y + 8, 3, {
          angle: 0.4,
          spread: 0.9,
          minSpeed: 80,
          maxSpeed: 210,
          minSize: 1.5,
          maxSize: 3.5,
          minLife: 0.14,
          maxLife: 0.28,
          colors: ['#00f0ff', '#ffffff'],
        });
        player.sparkTimer = 0.045;
      }
    } else if (player.x > maxX) {
      player.x = maxX;
      player.vx = Math.min(0, player.vx * -0.15);
      player.sparkTimer -= dt;
      if (player.sparkTimer <= 0) {
        spawnParticles(roadX + roadW - 3, player.y + 8, 3, {
          angle: Math.PI - 0.4,
          spread: 0.9,
          minSpeed: 80,
          maxSpeed: 210,
          minSize: 1.5,
          maxSize: 3.5,
          minLife: 0.14,
          maxLife: 0.28,
          colors: ['#ff2d8b', '#ffffff'],
        });
        player.sparkTimer = 0.045;
      }
    }

    // Smooth visual bank/tilt when steering
    const targetTilt = (player.vx / maxSteerSpeed) * 0.16;
    player.tilt += (targetTilt - player.tilt) * Math.min(1, dt * 14);

    // Exhaust glow trail particles
    player.exhaustTimer -= dt;
    if (player.exhaustTimer <= 0) {
      const exhaustColor = input.up ? ['#ffffff', '#00f0ff', '#ff2d8b'] : ['#00f0ff', '#38a9ff'];
      const offset = player.width * 0.22;
      spawnParticles(player.x - offset, player.y + player.height * 0.48, 1, {
        angle: Math.PI * 0.5,
        spread: 0.25,
        minSpeed: input.up ? 180 : 90,
        maxSpeed: input.up ? 310 : 160,
        minSize: input.up ? 2.5 : 1.8,
        maxSize: input.up ? 5 : 3.2,
        minLife: 0.12,
        maxLife: input.up ? 0.26 : 0.18,
        colors: exhaustColor,
      });
      spawnParticles(player.x + offset, player.y + player.height * 0.48, 1, {
        angle: Math.PI * 0.5,
        spread: 0.25,
        minSpeed: input.up ? 180 : 90,
        maxSpeed: input.up ? 310 : 160,
        minSize: input.up ? 2.5 : 1.8,
        maxSize: input.up ? 5 : 3.2,
        minLife: 0.12,
        maxLife: input.up ? 0.26 : 0.18,
        colors: exhaustColor,
      });
      player.exhaustTimer = input.up ? 0.018 : 0.036;
    }

    // Enemy spawning
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnEnemyWave(false);
      const minInterval = 0.42;
      const maxInterval = 1.08;
      const baseInterval = maxInterval - difficulty * (maxInterval - minInterval);
      spawnTimer = baseInterval * (0.82 + Math.random() * 0.36) * (input.up ? 0.85 : 1.0);
    }

    // Update enemies, dodging, near misses & collision
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      const relSpeed = Math.max(120, currentSpeed - e.ownSpeed * 0.58);
      e.y += relSpeed * dt;

      // Mark dodged once fully past player
      if (!e.passed && e.y - e.height * 0.5 > player.y + player.height * 0.5) {
        e.passed = true;
        carsDodged++;
        rawScore += 10;
      }

      // Collision check (generous forgiving hitboxes for great arcade feel)
      const pHalfW = player.width * 0.37;
      const pHalfH = player.height * 0.41;
      const eHalfW = e.width * 0.39;
      const eHalfH = e.height * 0.42;

      const dx = Math.abs(player.x - e.x);
      const dy = Math.abs(player.y - e.y);

      if (dx < pHalfW + eHalfW && dy < pHalfH + eHalfH) {
        triggerCrash(e);
        syncScoreUI();
        return;
      }

      // Near-miss bonus check
      const nearPadX = 24;
      if (!e.nearMissed && dy < pHalfH + eHalfH * 0.7 && dx < pHalfW + eHalfW + nearPadX) {
        e.nearMissed = true;
        nearMisses++;
        rawScore += 50;
        sound.playNearMiss();
        addFloatText(player.x, player.y - player.height * 0.55, 'CLOSE +50', '#00f0ff');
        const sparkX = (player.x + e.x) * 0.5;
        spawnParticles(sparkX, (player.y + e.y) * 0.5, 10, {
          minSpeed: 50,
          maxSpeed: 190,
          minSize: 1.5,
          maxSize: 3.5,
          minLife: 0.16,
          maxLife: 0.34,
          colors: ['#00f0ff', '#ffd166', '#ffffff'],
        });
      }

      if (e.y - e.height > viewH + 80) {
        enemies.splice(i, 1);
      }
    }

    updateParticles(dt);
    updateShockwaves(dt);
    updateFloatTexts(dt);
    syncScoreUI();
  }

  function updateDemoEnemies(dt) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.y += (currentSpeed * 0.65) * dt;
      if (e.y - e.height > viewH + 80) {
        enemies.splice(i, 1);
      }
    }
  }

  function updateBuildings(dt, speed) {
    for (const b of sideBuildings) {
      b.y += speed * 0.42 * dt;
      if (b.y > viewH + 140) {
        b.y = -b.h - Math.random() * 140;
        b.h = 90 + Math.random() * 110;
        b.w = 44 + Math.random() * 58;
        b.hue = Math.random() < 0.55 ? '186' : '330';
        b.glow = 0.14 + Math.random() * 0.2;
      }
    }
  }

  function updateSpeedLines(dt, speed) {
    for (const line of speedLines) {
      line.y += speed * line.speedMul * dt;
      if (line.y > viewH + line.len) {
        line.y = -line.len - Math.random() * 80;
        line.x = Math.random() * viewW;
      }
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= 1 - Math.min(0.4, dt * 1.8);
    }
  }

  function updateShockwaves(dt) {
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        shockwaves.splice(i, 1);
        continue;
      }
      const t = s.life / s.maxLife;
      s.radius = s.maxRadius * (1 - Math.pow(1 - t, 3));
    }
  }

  function updateFloatTexts(dt) {
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const f = floatTexts[i];
      f.life += dt;
      if (f.life >= f.maxLife) {
        floatTexts.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= 0.94;
    }
  }

  // ===== Rendering =====
  function roundedRectPath(x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function drawBackgroundAndHighway() {
    // Deep midnight backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, viewW, 0);
    bgGrad.addColorStop(0, '#050712');
    bgGrad.addColorStop(0.5, '#090e20');
    bgGrad.addColorStop(1, '#050712');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle cyberpunk synthwave perspective grid on outer margins
    const gridSpacing = 54;
    const gridOffset = (roadScroll * 0.42) % gridSpacing;
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = gridOffset; y < viewH; y += gridSpacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(roadX - shoulderW, y);
      ctx.moveTo(roadX + roadW + shoulderW, y);
      ctx.lineTo(viewW, y);
    }
    ctx.stroke();

    // Parallax neon rooftop silhouettes beside highway
    for (const b of sideBuildings) {
      const bx = b.side === -1 ? roadX - shoulderW - b.w - 18 : roadX + roadW + shoulderW + 18;
      if (bx + b.w < 0 || bx > viewW) continue;
      ctx.fillStyle = '#070b18';
      roundedRectPath(bx, b.y, b.w, b.h, 6);
      ctx.fill();
      ctx.strokeStyle = `hsla(${b.hue}, 100%, 62%, ${b.glow})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Tiny lit window strips
      ctx.fillStyle = `hsla(${b.hue}, 100%, 70%, ${b.glow * 0.65})`;
      const stripX = b.side === -1 ? bx + b.w - 10 : bx + 6;
      ctx.fillRect(stripX, b.y + 12, 4, b.h - 24);
    }

    // Highway shoulders
    const shoulderGradL = ctx.createLinearGradient(roadX - shoulderW, 0, roadX, 0);
    shoulderGradL.addColorStop(0, '#070a15');
    shoulderGradL.addColorStop(1, '#111830');
    ctx.fillStyle = shoulderGradL;
    ctx.fillRect(roadX - shoulderW, 0, shoulderW, viewH);

    const shoulderGradR = ctx.createLinearGradient(roadX + roadW, 0, roadX + roadW + shoulderW, 0);
    shoulderGradR.addColorStop(0, '#111830');
    shoulderGradR.addColorStop(1, '#070a15');
    ctx.fillStyle = shoulderGradR;
    ctx.fillRect(roadX + roadW, 0, shoulderW, viewH);

    // Asphalt surface with scrolling procedural grain
    ctx.save();
    ctx.beginPath();
    ctx.rect(roadX, 0, roadW, viewH);
    ctx.clip();

    if (asphaltPattern) {
      ctx.translate(0, roadScroll % 128);
      ctx.fillStyle = asphaltPattern;
      ctx.fillRect(roadX, -128, roadW, viewH + 256);
    } else {
      ctx.fillStyle = '#0f1322';
      ctx.fillRect(roadX, 0, roadW, viewH);
    }
    ctx.restore();

    // Subtle overhead neon color wash along the road center (shifts slightly with speed)
    const diff = Math.min(1, rawScore / 4000);
    const roadGlow = ctx.createLinearGradient(roadX, 0, roadX + roadW, 0);
    roadGlow.addColorStop(0, `rgba(0, 240, 255, ${0.12 + diff * 0.06})`);
    roadGlow.addColorStop(0.5, 'rgba(10, 14, 28, 0.0)');
    roadGlow.addColorStop(1, `rgba(255, 45, 139, ${0.12 + diff * 0.08})`);
    ctx.fillStyle = roadGlow;
    ctx.fillRect(roadX, 0, roadW, viewH);

    // Subtle tire wear tracks inside each lane
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let i = 0; i < LANE_COUNT; i++) {
      const cx = laneCenter(i);
      const trackOffset = laneW * 0.2;
      ctx.fillRect(cx - trackOffset - 5, 0, 10, viewH);
      ctx.fillRect(cx + trackOffset - 5, 0, 10, viewH);
    }

    // Moving dashed neon lane markings
    const dashLen = 46;
    const gapLen = 46;
    const period = dashLen + gapLen;
    const dashOffset = roadScroll % period;

    ctx.save();
    for (let lane = 1; lane < LANE_COUNT; lane++) {
      const lx = roadX + lane * laneW;
      const isCenter = lane === LANE_COUNT / 2;

      if (isCenter) {
        // Double subtle neon center line feel
        ctx.fillStyle = 'rgba(0, 240, 255, 0.72)';
        ctx.shadowColor = '#00f0ff';
        ctx.shadowBlur = 10;
      } else {
        ctx.fillStyle = 'rgba(205, 226, 255, 0.5)';
        ctx.shadowColor = '#66b8ff';
        ctx.shadowBlur = 5;
      }

      for (let y = dashOffset - period; y < viewH + period; y += period) {
        roundedRectPath(lx - (isCenter ? 2.5 : 2), y, isCenter ? 5 : 4, dashLen, 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Glowing side guardrails (cyan left, magenta right)
    ctx.save();
    ctx.shadowBlur = 16;
    ctx.shadowColor = '#00f0ff';
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(roadX - 4, 0, 4, viewH);

    ctx.shadowColor = '#ff2d8b';
    ctx.fillStyle = '#ff2d8b';
    ctx.fillRect(roadX + roadW, 0, 4, viewH);
    ctx.restore();

    // Moving reflector pylons / curb chevrons
    const pylonPeriod = 120;
    const pylonOffset = roadScroll % pylonPeriod;
    for (let y = pylonOffset - pylonPeriod; y < viewH + pylonPeriod; y += pylonPeriod) {
      // Soft pool of light onto the road shoulder
      const lg = ctx.createRadialGradient(roadX - 4, y + 6, 1, roadX - 4, y + 6, 46);
      lg.addColorStop(0, 'rgba(0, 240, 255, 0.24)');
      lg.addColorStop(1, 'rgba(0, 240, 255, 0)');
      ctx.fillStyle = lg;
      ctx.fillRect(roadX - 50, y - 40, 100, 92);

      const rg = ctx.createRadialGradient(roadX + roadW + 4, y + 6, 1, roadX + roadW + 4, y + 6, 46);
      rg.addColorStop(0, 'rgba(255, 45, 139, 0.24)');
      rg.addColorStop(1, 'rgba(255, 45, 139, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(roadX + roadW - 46, y - 40, 100, 92);

      // Pylon caps
      ctx.fillStyle = '#8ef8ff';
      ctx.fillRect(roadX - shoulderW * 0.65, y, 7, 14);
      ctx.fillStyle = '#ff85bb';
      ctx.fillRect(roadX + roadW + shoulderW * 0.65 - 7, y, 7, 14);
    }
  }

  function drawSpeedLines() {
    const speedFactor = Math.max(0, Math.min(1, (currentSpeed - 330) / 480));
    const alphaScale = (input.up ? 1.55 : 0.7) * (0.35 + speedFactor * 0.85);
    ctx.save();
    ctx.lineCap = 'round';
    for (const line of speedLines) {
      ctx.strokeStyle = `rgba(170, 235, 255, ${line.alpha * alphaScale})`;
      ctx.lineWidth = input.up ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(line.x, line.y);
      ctx.lineTo(line.x, line.y + line.len * (0.65 + speedFactor * 0.85));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCar(car, opts) {
    const { x, y, width: w, height: h } = car;
    const { body, trim, glow, glass, isPlayer, style, tilt } = opts;

    ctx.save();
    ctx.translate(x, y);
    if (tilt) ctx.rotate(tilt);

    // Headlight cones cast onto asphalt ahead of the car
    const coneLen = isPlayer ? h * 1.95 : h * 1.25;
    const coneSpread = isPlayer ? w * 1.35 : w * 0.9;
    const coneGrad = ctx.createLinearGradient(0, -h * 0.45, 0, -h * 0.45 - coneLen);
    if (isPlayer) {
      coneGrad.addColorStop(0, 'rgba(180, 248, 255, 0.34)');
      coneGrad.addColorStop(0.45, 'rgba(0, 240, 255, 0.11)');
      coneGrad.addColorStop(1, 'rgba(0, 240, 255, 0)');
    } else {
      coneGrad.addColorStop(0, 'rgba(255, 242, 200, 0.18)');
      coneGrad.addColorStop(1, 'rgba(255, 242, 200, 0)');
    }
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(-w * 0.38, -h * 0.44);
    ctx.lineTo(-coneSpread * 0.65, -h * 0.45 - coneLen);
    ctx.lineTo(coneSpread * 0.65, -h * 0.45 - coneLen);
    ctx.lineTo(w * 0.38, -h * 0.44);
    ctx.closePath();
    ctx.fill();

    // Ground contact shadow + neon underglow
    ctx.save();
    ctx.shadowColor = glow;
    ctx.shadowBlur = isPlayer ? 24 : 16;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
    roundedRectPath(-w * 0.52, -h * 0.46 + 4, w * 1.04, h * 0.96, w * 0.28);
    ctx.fill();
    ctx.restore();

    // Wheels (4 subtle dark rubber rectangles peeking from fenders)
    ctx.fillStyle = '#090b12';
    const wheelW = w * 0.14;
    const wheelH = h * 0.19;
    ctx.fillRect(-w * 0.55, -h * 0.32, wheelW, wheelH);
    ctx.fillRect(w * 0.55 - wheelW, -h * 0.32, wheelW, wheelH);
    ctx.fillRect(-w * 0.55, h * 0.14, wheelW, wheelH);
    ctx.fillRect(w * 0.55 - wheelW, h * 0.14, wheelW, wheelH);

    // Side mirrors
    ctx.fillStyle = trim;
    ctx.fillRect(-w * 0.58, -h * 0.14, w * 0.12, h * 0.055);
    ctx.fillRect(w * 0.46, -h * 0.14, w * 0.12, h * 0.055);

    // Main aerodynamic chassis
    const bodyGrad = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
    bodyGrad.addColorStop(0, body);
    bodyGrad.addColorStop(0.28, isPlayer ? '#162849' : '#2a2438');
    bodyGrad.addColorStop(0.5, isPlayer ? '#1d3560' : '#352b44');
    bodyGrad.addColorStop(0.72, isPlayer ? '#162849' : '#2a2438');
    bodyGrad.addColorStop(1, body);

    const chassisRadius = style === 'van' ? w * 0.18 : w * 0.3;
    roundedRectPath(-w * 0.5, -h * 0.5, w, h, chassisRadius);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    ctx.lineWidth = isPlayer ? 2 : 1.6;
    ctx.strokeStyle = trim;
    ctx.stroke();

    // Hood accent stripe(s)
    ctx.fillStyle = trim;
    if (style === 'muscle') {
      ctx.globalAlpha = 0.72;
      ctx.fillRect(-w * 0.14, -h * 0.47, w * 0.09, h * 0.94);
      ctx.fillRect(w * 0.05, -h * 0.47, w * 0.09, h * 0.94);
      ctx.globalAlpha = 1;
    } else if (isPlayer) {
      ctx.globalAlpha = 0.85;
      roundedRectPath(-w * 0.06, -h * 0.47, w * 0.12, h * 0.25, 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Cabin / Greenhouse
    const cabinW = style === 'van' ? w * 0.78 : w * 0.72;
    const cabinTop = style === 'van' ? -h * 0.36 : -h * 0.2;
    const cabinH = style === 'van' ? h * 0.74 : h * 0.46;

    // Front windshield
    roundedRectPath(-cabinW * 0.5, cabinTop, cabinW, cabinH, w * 0.16);
    ctx.fillStyle = glass;
    ctx.fill();

    // Roof panel inside greenhouse
    const roofH = style === 'van' ? cabinH * 0.72 : cabinH * 0.48;
    const roofY = style === 'van' ? cabinTop + cabinH * 0.16 : cabinTop + cabinH * 0.28;
    roundedRectPath(-cabinW * 0.4, roofY, cabinW * 0.8, roofH, w * 0.1);
    ctx.fillStyle = isPlayer ? '#0e1d38' : body;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.stroke();

    // Windshield specular reflection
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.beginPath();
    ctx.moveTo(-cabinW * 0.36, cabinTop + 4);
    ctx.lineTo(cabinW * 0.08, cabinTop + 4);
    ctx.lineTo(-cabinW * 0.14, roofY - 2);
    ctx.lineTo(-cabinW * 0.4, roofY - 2);
    ctx.closePath();
    ctx.fill();

    // Rear spoiler for sporty player / coupe / muscle
    if (isPlayer || style === 'coupe' || style === 'muscle') {
      ctx.fillStyle = isPlayer ? '#091020' : '#0c0b12';
      roundedRectPath(-w * 0.47, h * 0.37, w * 0.94, h * 0.09, 3);
      ctx.fill();
      ctx.strokeStyle = isPlayer ? '#00f0ff' : trim;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Headlights (bright crisp front LED strips)
    ctx.save();
    ctx.shadowColor = isPlayer ? '#00f0ff' : '#fff0c4';
    ctx.shadowBlur = 10;
    ctx.fillStyle = isPlayer ? '#d8ffff' : '#fff5d6';
    roundedRectPath(-w * 0.39, -h * 0.485, w * 0.24, h * 0.055, 2);
    ctx.fill();
    roundedRectPath(w * 0.15, -h * 0.485, w * 0.24, h * 0.055, 2);
    ctx.fill();
    ctx.restore();

    // Taillights (glowing neon red/magenta brake bars)
    ctx.save();
    const tailColor = isPlayer ? '#ff2d8b' : '#ff2a4d';
    ctx.shadowColor = tailColor;
    ctx.shadowBlur = isPlayer && input.down ? 16 : 9;
    ctx.fillStyle = isPlayer && input.down ? '#ff84b9' : tailColor;
    roundedRectPath(-w * 0.41, h * 0.445, w * 0.28, h * 0.048, 2);
    ctx.fill();
    roundedRectPath(w * 0.13, h * 0.445, w * 0.28, h * 0.048, 2);
    ctx.fill();
    ctx.restore();

    // Turbo boost flame when holding Up/W
    if (isPlayer && input.up && state === 'playing') {
      const flameH = h * (0.18 + Math.random() * 0.16);
      ctx.fillStyle = '#00f0ff';
      ctx.beginPath();
      ctx.moveTo(-w * 0.26, h * 0.49);
      ctx.lineTo(-w * 0.18, h * 0.49 + flameH);
      ctx.lineTo(-w * 0.1, h * 0.49);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(w * 0.1, h * 0.49);
      ctx.lineTo(w * 0.18, h * 0.49 + flameH);
      ctx.lineTo(w * 0.26, h * 0.49);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    for (const p of particles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawShockwaves() {
    ctx.save();
    for (const s of shockwaves) {
      const alpha = Math.max(0, 1 - s.life / s.maxLife);
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 4 * alpha + 1;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFloatTexts() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of floatTexts) {
      const t = f.life / f.maxLife;
      const alpha = t < 0.2 ? t / 0.2 : Math.max(0, 1 - (t - 0.2) / 0.8);
      ctx.globalAlpha = alpha;
      ctx.font = 'italic 900 17px "Segoe UI", system-ui, sans-serif';
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 12;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  function render() {
    ctx.save();

    // Screen shake offset on impact
    if (shakeIntensity > 0.2) {
      const sx = (Math.random() - 0.5) * shakeIntensity;
      const sy = (Math.random() - 0.5) * shakeIntensity;
      ctx.translate(sx, sy);
    }

    drawBackgroundAndHighway();
    drawSpeedLines();

    // Enemy cars
    for (const e of enemies) {
      drawCar(e, {
        body: e.palette.body,
        trim: e.palette.trim,
        glow: e.palette.glow,
        glass: e.palette.glass,
        isPlayer: false,
        style: e.style,
        tilt: 0,
      });
    }

    // Player car
    if (player.alive) {
      drawCar(player, {
        body: '#0c162b',
        trim: '#00f0ff',
        glow: input.up ? 'rgba(0, 240, 255, 0.85)' : 'rgba(0, 240, 255, 0.58)',
        glass: '#061224',
        isPlayer: true,
        style: 'coupe',
        tilt: player.tilt,
      });
    }

    drawParticles();
    drawShockwaves();
    drawFloatTexts();

    // Impact flash overlay
    if (flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
      ctx.fillRect(-30, -30, viewW + 60, viewH + 60);
    }

    ctx.restore();
  }

  // ===== Main Animation Loop =====
  function frame(timestamp) {
    if (!lastFrameTime) lastFrameTime = timestamp;
    const rawDt = (timestamp - lastFrameTime) / 1000;
    lastFrameTime = timestamp;
    const dt = Math.min(0.05, Math.max(0, rawDt)); // Clamp dt to prevent tab-switch jumps

    update(dt);
    render();

    window.requestAnimationFrame(frame);
  }

  // ===== Input Handlers =====
  function clearAllInputs() {
    input.left = false;
    input.right = false;
    input.up = false;
    input.down = false;
    activeTouchPointers.left.clear();
    activeTouchPointers.right.clear();
    leftBtn.classList.remove('active');
    rightBtn.classList.remove('active');
  }

  function handleKey(e, isDown) {
    const code = e.code;
    const key = e.key ? e.key.toLowerCase() : '';

    if (code === 'ArrowLeft' || key === 'a') {
      input.left = isDown;
      if (state === 'playing') e.preventDefault();
    } else if (code === 'ArrowRight' || key === 'd') {
      input.right = isDown;
      if (state === 'playing') e.preventDefault();
    } else if (code === 'ArrowUp' || key === 'w') {
      input.up = isDown;
      if (state === 'playing') e.preventDefault();
    } else if (code === 'ArrowDown' || key === 's') {
      input.down = isDown;
      if (state === 'playing') e.preventDefault();
    } else if (isDown && (code === 'KeyP' || code === 'Escape')) {
      if (state === 'playing' || state === 'paused') {
        e.preventDefault();
        togglePause();
      }
    } else if (isDown && (code === 'Enter' || code === 'Space')) {
      if (state === 'start' || state === 'gameover') {
        e.preventDefault();
        startGame();
      } else if (state === 'paused') {
        e.preventDefault();
        togglePause();
      }
    }
  }

  function bindTouchButton(btn, direction) {
    const setActive = (active) => {
      input[direction] = active;
      btn.classList.toggle('active', active);
    };

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sound.ensure();
      activeTouchPointers[direction].add(e.pointerId);
      try { btn.setPointerCapture(e.pointerId); } catch {}
      setActive(true);
    });

    const release = (e) => {
      activeTouchPointers[direction].delete(e.pointerId);
      if (activeTouchPointers[direction].size === 0) {
        setActive(false);
      }
    };

    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ===== Event Wiring =====
  window.addEventListener('resize', resize);
  window.addEventListener('keydown', (e) => handleKey(e, true), { passive: false });
  window.addEventListener('keyup', (e) => handleKey(e, false), { passive: false });
  window.addEventListener('blur', () => {
    clearAllInputs();
    if (state === 'playing') togglePause();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') {
      togglePause();
    }
  });

  bindTouchButton(leftBtn, 'left');
  bindTouchButton(rightBtn, 'right');

  startBtn.addEventListener('click', startGame);
  restartBtn.addEventListener('click', startGame);
  pauseBtn.addEventListener('click', togglePause);
  resumeBtn.addEventListener('click', togglePause);
  pauseRestartBtn.addEventListener('click', startGame);
  muteBtn.addEventListener('click', () => sound.toggleMute());

  // ===== Boot =====
  createAsphaltPattern();
  resize();
  resetRun();
  syncScoreUI();
  updateTouchVisibility();
  window.requestAnimationFrame(frame);
})();
