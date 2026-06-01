(function () {
  "use strict";

  const WORLD_WIDTH = 480;
  const WORLD_HEIGHT = 720;
  const PLAYER_LIVES = 3;
  const PLAYER_SPEED = 320;
  const BULLET_SPEED = 560;
  const ENEMY_BASE_SPEED = 125;
  const ENEMY_MAX_SPEED = 260;
  const ENEMY_SCORE = 100;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const scoreValue = document.getElementById("scoreValue");
  const livesValue = document.getElementById("livesValue");
  const stateValue = document.getElementById("stateValue");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayText = document.getElementById("overlayText");
  const primaryButton = document.getElementById("primaryButton");

  const keys = new Set();
  const assets = {
    player: loadImage("assets/player.png"),
    enemy: loadImage("assets/enemy.png"),
    background: loadImage("assets/background.png")
  };

  const state = {
    status: "idle",
    score: 0,
    lives: PLAYER_LIVES,
    elapsed: 0,
    lastTime: 0,
    spawnTimer: 0,
    fireTimer: 0,
    backgroundOffset: 0,
    player: null,
    bullets: [],
    enemies: [],
    explosions: []
  };

  function loadImage(src) {
    const image = new Image();
    const asset = { image, loaded: false, failed: false };

    image.onload = function () {
      asset.loaded = true;
    };

    image.onerror = function () {
      asset.failed = true;
    };

    image.src = src;
    return asset;
  }

  function initGame() {
    configureCanvas();
    bindEvents();
    resetToIdle();
    requestAnimationFrame(loop);
  }

  function configureCanvas() {
    const ratio = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
    canvas.width = WORLD_WIDTH * ratio;
    canvas.height = WORLD_HEIGHT * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function bindEvents() {
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", function (event) {
      keys.delete(event.code);
    });
    window.addEventListener("resize", configureCanvas);
    primaryButton.addEventListener("click", function () {
      if (state.status === "paused") {
        togglePause();
        return;
      }

      startGame();
    });
  }

  function handleKeyDown(event) {
    const controlKey = [
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "KeyW",
      "KeyA",
      "KeyS",
      "KeyD",
      "Space",
      "Enter"
    ].includes(event.code);

    if (controlKey) {
      event.preventDefault();
    }

    if (event.code === "Enter" && (state.status === "idle" || state.status === "gameOver")) {
      startGame();
      return;
    }

    if (event.code === "KeyP") {
      togglePause();
      return;
    }

    keys.add(event.code);

    if (event.code === "Space" && state.status === "playing") {
      fireBullet();
    }
  }

  function resetToIdle() {
    state.status = "idle";
    state.score = 0;
    state.lives = PLAYER_LIVES;
    state.elapsed = 0;
    state.spawnTimer = 0;
    state.fireTimer = 0;
    state.backgroundOffset = 0;
    state.player = createPlayer();
    state.bullets = [];
    state.enemies = [];
    state.explosions = [];
    showOverlay("Sky Strike", "WASD or arrow keys to move. Space fires. P pauses.", "Start Mission");
    updateHud();
  }

  function startGame() {
    state.status = "playing";
    state.score = 0;
    state.lives = PLAYER_LIVES;
    state.elapsed = 0;
    state.spawnTimer = 0;
    state.fireTimer = 0;
    state.player = createPlayer();
    state.bullets = [];
    state.enemies = [];
    state.explosions = [];
    overlay.classList.add("hidden");
    updateHud();
  }

  function togglePause() {
    if (state.status === "playing") {
      state.status = "paused";
      showOverlay("Paused", "Press P to resume the mission.", "Resume");
      updateHud();
      return;
    }

    if (state.status === "paused") {
      state.status = "playing";
      overlay.classList.add("hidden");
      updateHud();
    }
  }

  function createPlayer() {
    return {
      x: WORLD_WIDTH / 2,
      y: WORLD_HEIGHT - 96,
      width: 74,
      height: 108,
      radius: 30
    };
  }

  function loop(timestamp) {
    const seconds = timestamp / 1000;
    const dt = Math.min(0.033, Math.max(0, seconds - state.lastTime));
    state.lastTime = seconds;

    if (state.status === "playing") {
      update(dt);
    } else {
      state.backgroundOffset += 22 * dt;
      updateExplosions(dt);
    }

    render();
    requestAnimationFrame(loop);
  }

  function update(dt) {
    state.elapsed += dt;
    state.spawnTimer -= dt;
    state.fireTimer -= dt;
    state.backgroundOffset += (58 + state.elapsed * 2) * dt;

    movePlayer(dt);
    updateBullets(dt);
    updateEnemies(dt);
    updateExplosions(dt);
    spawnEnemies();
    checkCollisions();

    if (keys.has("Space")) {
      fireBullet();
    }

    updateHud();
  }

  function movePlayer(dt) {
    let dx = 0;
    let dy = 0;

    if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;

    if (dx !== 0 || dy !== 0) {
      const length = Math.hypot(dx, dy);
      state.player.x += (dx / length) * PLAYER_SPEED * dt;
      state.player.y += (dy / length) * PLAYER_SPEED * dt;
    }

    const marginX = state.player.width / 2;
    const marginY = state.player.height / 2;
    state.player.x = clamp(state.player.x, marginX, WORLD_WIDTH - marginX);
    state.player.y = clamp(state.player.y, 92 + marginY, WORLD_HEIGHT - marginY);
  }

  function fireBullet() {
    if (state.fireTimer > 0) {
      return;
    }

    state.fireTimer = 0.14;
    state.bullets.push({
      x: state.player.x,
      y: state.player.y - state.player.height / 2 + 10,
      width: 6,
      height: 18,
      radius: 6,
      speed: BULLET_SPEED
    });
  }

  function updateBullets(dt) {
    for (const bullet of state.bullets) {
      bullet.y -= bullet.speed * dt;
    }

    state.bullets = state.bullets.filter(function (bullet) {
      return bullet.y + bullet.height > -20;
    });
  }

  function spawnEnemies() {
    if (state.spawnTimer > 0) {
      return;
    }

    const difficulty = Math.min(1, state.elapsed / 80);
    const interval = 0.95 - difficulty * 0.42;
    const size = randomRange(58, 86);

    state.spawnTimer = interval;
    state.enemies.push({
      x: randomRange(size / 2 + 16, WORLD_WIDTH - size / 2 - 16),
      y: -size,
      width: size,
      height: size * 0.92,
      radius: size * 0.36,
      speed: randomRange(ENEMY_BASE_SPEED, ENEMY_MAX_SPEED) + difficulty * 65,
      drift: randomRange(-22, 22),
      wobble: randomRange(0, Math.PI * 2)
    });
  }

  function updateEnemies(dt) {
    for (const enemy of state.enemies) {
      enemy.y += enemy.speed * dt;
      enemy.x += Math.sin(state.elapsed * 2.5 + enemy.wobble) * enemy.drift * dt;
    }

    const survivors = [];
    for (const enemy of state.enemies) {
      if (enemy.y - enemy.height / 2 <= WORLD_HEIGHT + 30) {
        survivors.push(enemy);
        continue;
      }

      state.lives -= 1;
      addExplosion(enemy.x, WORLD_HEIGHT - 26, enemy.width * 0.42);
      if (state.lives <= 0) {
        endGame();
        return;
      }
    }
    state.enemies = survivors;
  }

  function checkCollisions() {
    for (let enemyIndex = state.enemies.length - 1; enemyIndex >= 0; enemyIndex -= 1) {
      const enemy = state.enemies[enemyIndex];

      for (let bulletIndex = state.bullets.length - 1; bulletIndex >= 0; bulletIndex -= 1) {
        const bullet = state.bullets[bulletIndex];
        if (circleHit(enemy, bullet)) {
          state.enemies.splice(enemyIndex, 1);
          state.bullets.splice(bulletIndex, 1);
          state.score += ENEMY_SCORE;
          addExplosion(enemy.x, enemy.y, enemy.width * 0.5);
          break;
        }
      }
    }

    for (let index = state.enemies.length - 1; index >= 0; index -= 1) {
      const enemy = state.enemies[index];
      if (circleHit(state.player, enemy)) {
        state.enemies.splice(index, 1);
        state.lives -= 1;
        addExplosion(enemy.x, enemy.y, enemy.width * 0.62);
        addExplosion(state.player.x, state.player.y, state.player.width * 0.45);

        if (state.lives <= 0) {
          endGame();
          return;
        }
      }
    }
  }

  function endGame() {
    state.status = "gameOver";
    showOverlay("Mission Failed", "Final score: " + state.score + ". Press Enter to fly again.", "Restart");
    updateHud();
  }

  function addExplosion(x, y, size) {
    state.explosions.push({
      x,
      y,
      size,
      age: 0,
      duration: 0.38
    });
  }

  function updateExplosions(dt) {
    for (const explosion of state.explosions) {
      explosion.age += dt;
    }

    state.explosions = state.explosions.filter(function (explosion) {
      return explosion.age < explosion.duration;
    });
  }

  function render() {
    ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    drawBackground();
    drawContrails();
    drawBullets();
    drawEnemies();
    drawPlayer();
    drawExplosions();
    drawVignette();
  }

  function drawBackground() {
    const asset = assets.background;

    if (asset.loaded) {
      const scale = Math.max(WORLD_WIDTH / asset.image.width, WORLD_HEIGHT / asset.image.height);
      const width = asset.image.width * scale;
      const height = asset.image.height * scale;
      const x = (WORLD_WIDTH - width) / 2;

      const firstTile = Math.floor(state.backgroundOffset / height);
      const offset = state.backgroundOffset - firstTile * height;
      const startY = -offset;

      for (let tile = 0; startY + tile * height < WORLD_HEIGHT; tile += 1) {
        drawBackgroundTile(asset.image, x, startY + tile * height, width, height, firstTile + tile);
      }

      drawAtmosphericBlend();
      return;
    }

    const gradient = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    gradient.addColorStop(0, "#9fd0f1");
    gradient.addColorStop(0.52, "#4d97c9");
    gradient.addColorStop(1, "#164e7a");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  }

  function drawBackgroundTile(image, x, y, width, height, tileIndex) {
    if (tileIndex % 2 === 0) {
      ctx.drawImage(image, x, y, width, height);
      return;
    }

    ctx.save();
    ctx.translate(x, y + height);
    ctx.scale(1, -1);
    ctx.drawImage(image, 0, 0, width, height);
    ctx.restore();
  }

  function drawAtmosphericBlend() {
    const haze = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    haze.addColorStop(0, "rgba(255, 255, 255, 0.16)");
    haze.addColorStop(0.45, "rgba(126, 184, 222, 0.04)");
    haze.addColorStop(1, "rgba(16, 70, 112, 0.16)");

    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  }

  function drawContrails() {
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i += 1) {
      const x = ((i * 83 + state.elapsed * 18) % (WORLD_WIDTH + 80)) - 40;
      const y = (i * 117 + state.backgroundOffset * 1.8) % WORLD_HEIGHT;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 30, y + 64);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayer() {
    const player = state.player;
    const asset = assets.player;

    if (asset.loaded) {
      drawImageCentered(asset.image, player.x, player.y, player.width, player.height);
      return;
    }

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.fillStyle = "#7899b4";
    ctx.strokeStyle = "#dcebf7";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -player.height / 2);
    ctx.lineTo(player.width / 2, player.height / 8);
    ctx.lineTo(player.width / 6, player.height / 5);
    ctx.lineTo(player.width / 5, player.height / 2);
    ctx.lineTo(0, player.height / 3);
    ctx.lineTo(-player.width / 5, player.height / 2);
    ctx.lineTo(-player.width / 6, player.height / 5);
    ctx.lineTo(-player.width / 2, player.height / 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawEnemies() {
    const asset = assets.enemy;

    for (const enemy of state.enemies) {
      if (asset.loaded) {
        drawImageCentered(asset.image, enemy.x, enemy.y, enemy.width, enemy.height);
      } else {
        drawEnemyFallback(enemy);
      }
    }
  }

  function drawEnemyFallback(enemy) {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.fillStyle = "#232a32";
    ctx.strokeStyle = "#e25444";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, enemy.height / 2);
    ctx.lineTo(enemy.width / 2, -enemy.height / 8);
    ctx.lineTo(enemy.width / 5, -enemy.height / 2);
    ctx.lineTo(0, -enemy.height / 3);
    ctx.lineTo(-enemy.width / 5, -enemy.height / 2);
    ctx.lineTo(-enemy.width / 2, -enemy.height / 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawBullets() {
    for (const bullet of state.bullets) {
      const gradient = ctx.createLinearGradient(bullet.x, bullet.y - bullet.height, bullet.x, bullet.y + bullet.height);
      gradient.addColorStop(0, "rgba(255, 255, 255, 0)");
      gradient.addColorStop(0.3, "#ffffff");
      gradient.addColorStop(1, "#f6c453");
      ctx.fillStyle = gradient;
      ctx.shadowColor = "#ffe08a";
      ctx.shadowBlur = 12;
      roundRect(bullet.x - bullet.width / 2, bullet.y - bullet.height / 2, bullet.width, bullet.height, 3);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  function drawExplosions() {
    for (const explosion of state.explosions) {
      const progress = explosion.age / explosion.duration;
      const radius = explosion.size * (0.55 + progress * 0.8);
      const alpha = 1 - progress;
      const gradient = ctx.createRadialGradient(explosion.x, explosion.y, 0, explosion.x, explosion.y, radius);

      gradient.addColorStop(0, "rgba(255, 255, 255, " + alpha + ")");
      gradient.addColorStop(0.25, "rgba(246, 196, 83, " + alpha + ")");
      gradient.addColorStop(0.64, "rgba(240, 109, 94, " + alpha * 0.75 + ")");
      gradient.addColorStop(1, "rgba(64, 26, 18, 0)");

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(explosion.x, explosion.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawVignette() {
    const gradient = ctx.createRadialGradient(
      WORLD_WIDTH / 2,
      WORLD_HEIGHT / 2,
      WORLD_WIDTH * 0.15,
      WORLD_WIDTH / 2,
      WORLD_HEIGHT / 2,
      WORLD_HEIGHT * 0.7
    );

    gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
    gradient.addColorStop(1, "rgba(0, 0, 0, 0.38)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  }

  function drawImageCentered(image, x, y, width, height) {
    ctx.drawImage(image, x - width / 2, y - height / 2, width, height);
  }

  function circleHit(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function roundRect(x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }

  function showOverlay(title, text, buttonText) {
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    primaryButton.textContent = buttonText;
    overlay.classList.remove("hidden");
  }

  function updateHud() {
    scoreValue.textContent = String(state.score);
    livesValue.textContent = String(Math.max(0, state.lives));
    stateValue.textContent = statusLabel(state.status);
  }

  function statusLabel(status) {
    if (status === "playing") return "Active";
    if (status === "paused") return "Paused";
    if (status === "gameOver") return "Failed";
    return "Ready";
  }

  window.initGame = initGame;
  window.startGame = startGame;
  window.togglePause = togglePause;

  initGame();
})();
