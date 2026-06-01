import * as THREE from "./vendor/three.module.js";

const canvas = document.getElementById("simCanvas");
const speedValue = document.getElementById("speedValue");
const altitudeValue = document.getElementById("altitudeValue");
const throttleValue = document.getElementById("throttleValue");
const enemyValue = document.getElementById("enemyValue");
const missionText = document.getElementById("missionText");
const targetText = document.getElementById("targetText");
const radarDots = document.getElementById("radarDots");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");
const startButton = document.getElementById("startButton");

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x86c6ee);
scene.fog = new THREE.FogExp2(0x9fd0f1, 0.0018);

const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, 6000);
let lastFrameTime = performance.now();
const keys = new Set();

const player = {
  group: createJet({ body: 0x416d91, wing: 0x6f91ad, canopy: 0x121820, accent: 0xd9edf7 }),
  throttle: 0,
  speed: 0,
  pitch: 0,
  yaw: 0,
  roll: 0,
  airborne: false,
  landed: true,
  fireCooldown: 0,
  score: 0
};

const state = {
  phase: "ready",
  elapsed: 0,
  enemies: [],
  projectiles: [],
  explosions: [],
  target: null
};

const runway = {
  halfWidth: 36,
  zMin: -430,
  zMax: 340
};

const scratchForward = new THREE.Vector3();
const scratchRight = new THREE.Vector3();
const scratchUp = new THREE.Vector3(0, 1, 0);
const scratchVector = new THREE.Vector3();

setupWorld();
scene.add(player.group);
resetMission();
bindEvents();
animate();

function setupWorld() {
  scene.add(new THREE.HemisphereLight(0xd9f2ff, 0x30506a, 1.8));

  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-220, 360, 140);
  sun.castShadow = true;
  sun.shadow.camera.left = -600;
  sun.shadow.camera.right = 600;
  sun.shadow.camera.top = 600;
  sun.shadow.camera.bottom = -600;
  scene.add(sun);

  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000, 80, 80),
    new THREE.MeshStandardMaterial({ color: 0x1d79a8, roughness: 0.72, metalness: 0.02 })
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.08;
  ocean.receiveShadow = true;
  scene.add(ocean);

  const runwayMesh = new THREE.Mesh(
    new THREE.BoxGeometry(runway.halfWidth * 2, 0.18, runway.zMax - runway.zMin),
    new THREE.MeshStandardMaterial({ color: 0x2d3036, roughness: 0.86 })
  );
  runwayMesh.position.set(0, 0.02, (runway.zMin + runway.zMax) / 2);
  runwayMesh.receiveShadow = true;
  scene.add(runwayMesh);

  addRunwayMarkings();
  addIslandTerrain();
  addCloudLayer();
}

function addRunwayMarkings() {
  const centerMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (let z = runway.zMin + 38; z < runway.zMax - 30; z += 54) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 26), centerMaterial);
    mark.position.set(0, 0.16, z);
    scene.add(mark);
  }

  const edgeMaterial = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  for (const x of [-runway.halfWidth + 3, runway.halfWidth - 3]) {
    for (let z = runway.zMin + 12; z < runway.zMax; z += 32) {
      const light = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 4), edgeMaterial);
      light.position.set(x, 0.22, z);
      scene.add(light);
    }
  }
}

function addIslandTerrain() {
  const material = new THREE.MeshStandardMaterial({ color: 0x5d7b54, roughness: 0.94 });
  for (let i = 0; i < 18; i += 1) {
    const radius = rand(55, 190);
    const island = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * rand(0.8, 1.1), rand(2, 8), 24), material);
    island.position.set(rand(-1800, 1800), -1.2, rand(-1800, 1800));
    island.scale.z = rand(0.45, 1.3);
    island.rotation.y = rand(0, Math.PI);
    island.receiveShadow = true;
    scene.add(island);
  }
}

function addCloudLayer() {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    roughness: 1
  });

  for (let i = 0; i < 70; i += 1) {
    const cloud = new THREE.Group();
    const puffCount = Math.floor(rand(3, 7));
    for (let j = 0; j < puffCount; j += 1) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(rand(14, 34), 10, 8), material);
      puff.position.set(rand(-38, 38), rand(-7, 7), rand(-24, 24));
      puff.scale.set(rand(1.3, 2.6), rand(0.25, 0.55), rand(0.8, 1.8));
      cloud.add(puff);
    }
    cloud.position.set(rand(-2200, 2200), rand(140, 380), rand(-2300, 1200));
    scene.add(cloud);
  }
}

function createJet(colors) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colors.body, roughness: 0.38, metalness: 0.44 });
  const wingMat = new THREE.MeshStandardMaterial({ color: colors.wing, roughness: 0.46, metalness: 0.34 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: colors.canopy, roughness: 0.18, metalness: 0.2 });
  const accentMat = new THREE.MeshBasicMaterial({ color: colors.accent });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.55, 13, 18), bodyMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;
  group.add(fuselage);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.2, 18), bodyMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -8.4;
  nose.castShadow = true;
  group.add(nose);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 8), canopyMat);
  canopy.position.set(0, 0.72, -3.2);
  canopy.scale.set(0.72, 0.34, 1.45);
  canopy.castShadow = true;
  group.add(canopy);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(14, 0.22, 3.2), wingMat);
  wing.position.z = 0.4;
  wing.castShadow = true;
  group.add(wing);

  const tailWing = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.2, 2), wingMat);
  tailWing.position.z = 5.2;
  tailWing.castShadow = true;
  group.add(tailWing);

  for (const x of [-2.4, 2.4]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.1, 2.1), wingMat);
    fin.position.set(x, 1.05, 5.2);
    fin.rotation.z = x < 0 ? -0.22 : 0.22;
    fin.castShadow = true;
    group.add(fin);
  }

  for (const x of [-1.05, 1.05]) {
    const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.58, 1.2, 16), accentMat);
    engine.rotation.x = Math.PI / 2;
    engine.position.set(x, -0.18, 7);
    group.add(engine);
  }

  return group;
}

function bindEvents() {
  window.addEventListener("keydown", (event) => {
    if (isGameKey(event.code)) event.preventDefault();
    if (event.code === "KeyR") resetMission();
    keys.add(event.code);
  });

  window.addEventListener("keyup", (event) => {
    keys.delete(event.code);
  });

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  startButton.addEventListener("click", () => {
    if (state.phase === "ready" || state.phase === "failed" || state.phase === "complete") {
      resetMission();
    }
    state.phase = "sortie";
    overlay.classList.add("hidden");
  });
}

function isGameKey(code) {
  return ["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "Space", "KeyR"].includes(code);
}

function resetMission() {
  player.throttle = 0;
  player.speed = 0;
  player.pitch = 0;
  player.yaw = 0;
  player.roll = 0;
  player.airborne = false;
  player.landed = true;
  player.fireCooldown = 0;
  player.score = 0;
  player.group.position.set(0, 2.4, 260);
  player.group.rotation.set(0, 0, 0);

  clearArray(state.enemies, (enemy) => scene.remove(enemy.group));
  clearArray(state.projectiles, (projectile) => scene.remove(projectile.mesh));
  clearArray(state.explosions, (explosion) => scene.remove(explosion.group));

  state.elapsed = 0;
  state.phase = "ready";
  spawnEnemies();
  setOverlay("Sky Strike 3D", "从跑道加速起飞，寻找敌机并击落它们，然后返航降落。", "开始任务");
  updateHud();
}

function spawnEnemies() {
  const placements = [
    [-520, 150, -850],
    [620, 185, -1220],
    [-140, 220, -1540],
    [820, 130, -480]
  ];

  for (const [x, y, z] of placements) {
    const group = createJet({ body: 0x262a31, wing: 0x3d424a, canopy: 0x140d10, accent: 0xff4a43 });
    group.scale.setScalar(1.25);
    group.position.set(x, y, z);
    group.rotation.y = rand(0, Math.PI * 2);
    scene.add(group);

    const marker = new THREE.Mesh(
      new THREE.TorusGeometry(18, 1.8, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0xff554d })
    );
    marker.rotation.x = Math.PI / 2;
    group.add(marker);

    state.enemies.push({
      group,
      base: new THREE.Vector3(x, y, z),
      phase: rand(0, Math.PI * 2),
      radius: rand(110, 210),
      speed: rand(0.16, 0.28),
      health: 2,
      alive: true
    });
  }
}

function animate() {
  const now = performance.now();
  const dt = Math.min((now - lastFrameTime) / 1000, 0.033);
  lastFrameTime = now;

  if (state.phase !== "ready" && state.phase !== "failed" && state.phase !== "complete") {
    state.elapsed += dt;
    updatePlayer(dt);
    updateEnemies(dt);
    updateProjectiles(dt);
    updateExplosions(dt);
    updateMissionState();
  } else {
    updateCamera(dt);
  }

  updateHud();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

function updatePlayer(dt) {
  const throttleDelta = 0.42 * dt;
  if (keys.has("ShiftLeft") || keys.has("ShiftRight")) player.throttle += throttleDelta;
  if (keys.has("ControlLeft") || keys.has("ControlRight")) player.throttle -= throttleDelta;
  player.throttle = clamp(player.throttle, 0, 1);

  const targetSpeed = 18 + player.throttle * 235;
  player.speed += (targetSpeed - player.speed) * (player.airborne ? 0.42 : 0.7) * dt;

  const pitchInput = (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0);
  const rollInput = (keys.has("KeyA") ? 1 : 0) - (keys.has("KeyD") ? 1 : 0);
  const yawInput = (keys.has("KeyQ") ? 1 : 0) - (keys.has("KeyE") ? 1 : 0);

  player.pitch = clamp(player.pitch + pitchInput * 0.82 * dt, -0.45, 0.55);
  player.roll = clamp(player.roll + rollInput * 1.6 * dt, -0.85, 0.85);
  player.yaw += (yawInput * 0.88 + player.roll * 0.62) * dt * clamp(player.speed / 120, 0.18, 1.4);

  if (!pitchInput) player.pitch += (0 - player.pitch) * 0.8 * dt;
  if (!rollInput) player.roll += (0 - player.roll) * 1.35 * dt;

  player.group.rotation.set(player.pitch, player.yaw, player.roll, "YXZ");
  getNoseDirection(scratchForward);

  if (player.airborne) {
    player.group.position.addScaledVector(scratchForward, player.speed * dt);
    const lowSpeedSink = Math.max(0, 92 - player.speed) * 0.42;
    const neutralSink = 7.2 * (1 - player.throttle);
    player.group.position.y -= (neutralSink + lowSpeedSink) * dt;
  } else {
    const groundForward = scratchForward.set(Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    player.group.position.addScaledVector(groundForward, player.speed * dt);
    player.group.position.y = 2.4;
    player.pitch = clamp(player.pitch, -0.04, 0.24);
    player.roll *= 0.86;

    if (player.speed > 82 && player.pitch > 0.1) {
      player.airborne = true;
      player.landed = false;
      player.group.position.y = 4.2;
    }
  }

  if (keys.has("Space")) fireProjectile();

  constrainWorld();
  checkLandingOrCrash();
  updateCamera(dt);
}

function constrainWorld() {
  const position = player.group.position;
  position.x = clamp(position.x, -2400, 2400);
  position.z = clamp(position.z, -2600, 1200);
  position.y = clamp(position.y, -20, 620);
}

function checkLandingOrCrash() {
  if (!player.airborne) return;

  const altitude = player.group.position.y;
  if (altitude > 2.7) return;

  const onRunway = isOnRunway(player.group.position);
  const gentle = player.speed > 45 && player.speed < 105 && Math.abs(player.pitch) < 0.18 && Math.abs(player.roll) < 0.25;

  if (onRunway && gentle) {
    player.airborne = false;
    player.landed = true;
    player.group.position.y = 2.4;
    player.pitch = 0;
    player.roll = 0;
    player.speed *= 0.62;
    if (state.phase === "return") completeMission();
    return;
  }

  failMission("坠毁：降落速度、姿态或位置不稳定。");
}

function isOnRunway(position) {
  return Math.abs(position.x) <= runway.halfWidth && position.z >= runway.zMin && position.z <= runway.zMax;
}

function updateEnemies(dt) {
  for (const enemy of state.enemies) {
    const t = state.elapsed * enemy.speed + enemy.phase;
    enemy.group.position.set(
      enemy.base.x + Math.cos(t) * enemy.radius,
      enemy.base.y + Math.sin(t * 0.7) * 24,
      enemy.base.z + Math.sin(t) * enemy.radius
    );
    enemy.group.rotation.y = -t + Math.PI * 0.5;
    enemy.group.rotation.z = Math.sin(t * 1.4) * 0.22;
  }
}

function fireProjectile() {
  if (player.fireCooldown > 0) return;
  player.fireCooldown = 0.16;

  getNoseDirection(scratchForward);
  scratchRight.set(1, 0, 0).applyQuaternion(player.group.quaternion);

  for (const side of [-1, 1]) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.8, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffdf72 })
    );
    mesh.position.copy(player.group.position)
      .addScaledVector(scratchForward, 9)
      .addScaledVector(scratchRight, side * 3.3);
    scene.add(mesh);

    state.projectiles.push({
      mesh,
      velocity: scratchForward.clone().multiplyScalar(player.speed + 430),
      life: 2.2,
      radius: 5
    });
  }
}

function updateProjectiles(dt) {
  player.fireCooldown = Math.max(0, player.fireCooldown - dt);

  for (let i = state.projectiles.length - 1; i >= 0; i -= 1) {
    const projectile = state.projectiles[i];
    projectile.life -= dt;
    projectile.mesh.position.addScaledVector(projectile.velocity, dt);

    let hit = false;
    for (let j = state.enemies.length - 1; j >= 0; j -= 1) {
      const enemy = state.enemies[j];
      const distance = projectile.mesh.position.distanceTo(enemy.group.position);
      if (distance < 23) {
        enemy.health -= 1;
        hit = true;
        addExplosion(projectile.mesh.position, 20);
        if (enemy.health <= 0) {
          addExplosion(enemy.group.position, 58);
          scene.remove(enemy.group);
          state.enemies.splice(j, 1);
          player.score += 1;
        }
        break;
      }
    }

    if (hit || projectile.life <= 0) {
      scene.remove(projectile.mesh);
      state.projectiles.splice(i, 1);
    }
  }
}

function addExplosion(position, size) {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9 });
  const core = new THREE.Mesh(new THREE.SphereGeometry(size * 0.22, 14, 10), material);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(size * 0.46, size * 0.035, 8, 32), material);
  ring.rotation.x = Math.PI / 2;
  group.add(core, ring);
  group.position.copy(position);
  scene.add(group);
  state.explosions.push({ group, age: 0, duration: 0.55, size });
}

function updateExplosions(dt) {
  for (let i = state.explosions.length - 1; i >= 0; i -= 1) {
    const explosion = state.explosions[i];
    explosion.age += dt;
    const progress = explosion.age / explosion.duration;
    explosion.group.scale.setScalar(1 + progress * 2.8);
    explosion.group.children.forEach((child) => {
      child.material.opacity = 1 - progress;
    });

    if (progress >= 1) {
      scene.remove(explosion.group);
      state.explosions.splice(i, 1);
    }
  }
}

function updateMissionState() {
  if (state.phase === "sortie" && player.airborne && player.group.position.y > 35) {
    state.phase = "engage";
  }

  if ((state.phase === "engage" || state.phase === "sortie") && state.enemies.length === 0) {
    state.phase = "return";
  }

  state.target = findNearestEnemy();
}

function completeMission() {
  state.phase = "complete";
  setOverlay("任务完成", "敌机已全部击落，并成功降落返航。", "再飞一次");
}

function failMission(reason) {
  if (state.phase === "failed") return;
  state.phase = "failed";
  setOverlay("任务失败", reason, "重新开始");
}

function findNearestEnemy() {
  let best = null;
  let bestDistance = Infinity;
  for (const enemy of state.enemies) {
    const distance = player.group.position.distanceTo(enemy.group.position);
    if (distance < bestDistance) {
      best = enemy;
      bestDistance = distance;
    }
  }
  return best;
}

function updateCamera(dt) {
  getNoseDirection(scratchForward);
  scratchUp.set(0, 1, 0);

  const ideal = scratchVector.copy(player.group.position)
    .addScaledVector(scratchForward, -52)
    .addScaledVector(scratchUp, player.airborne ? 19 : 13);
  camera.position.lerp(ideal, 1 - Math.pow(0.001, dt));

  const lookAt = player.group.position.clone()
    .addScaledVector(scratchForward, 95)
    .addScaledVector(scratchUp, 8);
  camera.lookAt(lookAt);
}

function getNoseDirection(target) {
  return target.set(0, 0, -1).applyQuaternion(player.group.quaternion).normalize();
}

function updateHud() {
  speedValue.textContent = Math.round(player.speed).toString();
  altitudeValue.textContent = Math.max(0, Math.round(player.group.position.y - 2.4)).toString();
  throttleValue.textContent = Math.round(player.throttle * 100) + "%";
  enemyValue.textContent = state.enemies.length.toString();
  missionText.textContent = missionLabel();
  targetText.textContent = targetLabel();
  updateRadar();
}

function missionLabel() {
  if (state.phase === "ready") return "任务待命：从跑道起飞";
  if (state.phase === "sortie") return player.airborne ? "爬升中：高度超过 35 后接敌" : "起飞：Shift 加油门，W 轻拉升";
  if (state.phase === "engage") return "接敌：寻找红色目标并开火";
  if (state.phase === "return") return "返航：回到跑道，低速小姿态降落";
  if (state.phase === "complete") return "任务完成";
  return "任务失败";
}

function targetLabel() {
  if (!state.target) {
    return state.phase === "return" ? "目标：跑道中心线" : "目标：暂无敌机";
  }

  const toTarget = scratchVector.copy(state.target.group.position).sub(player.group.position);
  const distance = Math.round(toTarget.length());
  const altitude = Math.round(state.target.group.position.y - player.group.position.y);
  const bearing = bearingToTarget(toTarget);
  return "目标 " + distance + "m / 方位 " + bearing + " / 高差 " + altitude + "m";
}

function bearingToTarget(vector) {
  const targetAngle = Math.atan2(vector.x, -vector.z);
  let diff = targetAngle - player.yaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const degrees = Math.round(THREE.MathUtils.radToDeg(diff));
  if (Math.abs(degrees) < 8) return "前方";
  return degrees > 0 ? "右 " + degrees + "°" : "左 " + Math.abs(degrees) + "°";
}

function updateRadar() {
  radarDots.innerHTML = "";
  const range = 1500;
  for (const enemy of state.enemies) {
    const dx = enemy.group.position.x - player.group.position.x;
    const dz = enemy.group.position.z - player.group.position.z;
    const rotatedX = Math.cos(-player.yaw) * dx - Math.sin(-player.yaw) * dz;
    const rotatedZ = Math.sin(-player.yaw) * dx + Math.cos(-player.yaw) * dz;
    const x = clamp(rotatedX / range, -1, 1) * 66 + 77;
    const y = clamp(rotatedZ / range, -1, 1) * 66 + 77;
    const dot = document.createElement("span");
    dot.style.left = x + "px";
    dot.style.top = y + "px";
    radarDots.appendChild(dot);
  }
}

function clearArray(items, dispose) {
  while (items.length) {
    dispose(items.pop());
  }
}

function setOverlay(title, text, buttonText) {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  startButton.textContent = buttonText;
  overlay.classList.remove("hidden");
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}
