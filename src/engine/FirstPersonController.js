import * as THREE from 'three';

const ZERO_NDC = new THREE.Vector2(0, 0);

export class FirstPersonController {
  constructor(camera, options = {}) {
    this.camera = camera;
    this.eyeHeight = options.eyeHeight ?? 2.3;
    this.moveSpeed = options.moveSpeed ?? 23;
    this.sprintMultiplier = options.sprintMultiplier ?? 1.78;
    this.jumpVelocity = options.jumpVelocity ?? 12.5;
    this.jetVelocity = options.jetVelocity ?? 22;
    this.gravity = options.gravity ?? 28;
    this.lookSensitivity = options.lookSensitivity ?? 0.0045;
    this.bounds = options.bounds ?? 370;
    this.fpsFov = options.fpsFov ?? 68;
    this.savedFov = camera.fov;

    this.enabled = false;
    this.yaw = 0;
    this.pitch = 0.05;
    this.position = new THREE.Vector3(0, this.eyeHeight, 44);
    this.velocityY = 0;
    this.isGrounded = true;
    this.groundY = 0;

    this.jetFuel = 100;
    this.maxJetFuel = 100;
    this.isJetting = false;
    this.crouching = false;
    this.playerRadius = 1.35;
    this.moveInput = { x: 0, y: 0 };
    this.sprint = false;
    this.bobPhase = 0;
    this.landingDip = 0;
    this.shake = 0;
    this.drivingVehicle = null;
    this.currentSpeedKmh = 0;
    this.onInteract = options.onInteract || null;
    this.mapManager = options.mapManager || null;

    this._keys = new Set();
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._camTarget = new THREE.Vector3();
  }

  setMapManager(mm) {
    this.mapManager = mm;
  }

  enable(startPos = null, lookAtPos = null) {
    if (!this.enabled) this.savedFov = this.camera.fov;
    this.enabled = true;
    this.camera.fov = this.fpsFov;
    this.camera.rotation.order = 'YXZ';
    this.camera.updateProjectionMatrix();

    if (startPos) this.position.set(startPos.x, this.eyeHeight, startPos.z);
    else this.position.set(0, this.eyeHeight, 44);
    this.groundY = this._sampleGround(this.position.x, this.position.z);
    this.position.y = Math.max(this.position.y, this.groundY + this.eyeHeight);
    this._resolveBuildingCollision();
    this.velocityY = 0;
    this.isGrounded = true;
    this.jetFuel = this.maxJetFuel;
    this.isJetting = false;
    this.crouching = false;
    this.landingDip = 0;

    if (lookAtPos) {
      this.yaw = Math.atan2(-(lookAtPos.x - this.position.x), -(lookAtPos.z - this.position.z));
      this.pitch = 0.06;
    }

    this.moveInput.x = 0; this.moveInput.y = 0;
    this.sprint = false; this.drivingVehicle = null; this.currentSpeedKmh = 0;
    this._keys.clear();
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    this._applyCamera(0, false);
  }

  disable() {
    if (!this.enabled) return;
    this.enabled = false;
    this.camera.fov = this.savedFov;
    this.camera.updateProjectionMatrix();
    this._keys.clear();
    this.moveInput.x = 0; this.moveInput.y = 0;
    this.sprint = false; this.isJetting = false; this.crouching = false;
    this.drivingVehicle = null; this.currentSpeedKmh = 0;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  setMoveInput(x, y) {
    const mag = Math.hypot(x, y);
    if (mag > 1) { this.moveInput.x = x / mag; this.moveInput.y = y / mag; }
    else { this.moveInput.x = x; this.moveInput.y = y; }
  }

  setSprint(flag) { this.sprint = Boolean(flag); }
  setCrouch(flag) { this.crouching = Boolean(flag); }
  setJet(flag) { this.isJetting = Boolean(flag); }

  jump() {
    if (!this.enabled) return;
    if (this.isGrounded) {
      this.velocityY = this.jumpVelocity;
      this.isGrounded = false;
      this.crouching = false;
    } else if (this.jetFuel > 14) {
      this.velocityY = Math.max(this.velocityY, this.jetVelocity * 0.85);
      this.jetFuel = Math.max(0, this.jetFuel - 20);
      this.addShake(0.18);
    }
  }

  applyLookDelta(dx, dy) {
    if (!this.enabled) return;
    this.yaw -= dx * this.lookSensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * this.lookSensitivity, -1.35, 1.35);
  }

  addShake(amount) {
    this.shake = Math.min(1, this.shake + Math.max(0, amount));
  }

  enterVehicle(vehicle) {
    if (!vehicle) return;
    this.drivingVehicle = vehicle;
    this.currentSpeedKmh = 0;
    this.velocityY = 0;
    this.isGrounded = true;
    this.isJetting = false;
    const h = vehicle.driveHeading || 0;
    this.yaw = h + Math.PI;
    this.pitch = -0.14;
  }

  exitVehicle() {
    if (!this.drivingVehicle) return null;
    const v = this.drivingVehicle;
    this.drivingVehicle = null;
    this.currentSpeedKmh = 0;
    const h = v.driveHeading || 0;
    const sx = THREE.MathUtils.clamp(v.group.position.x + Math.cos(h) * 5.2, -this.bounds, this.bounds);
    const sz = THREE.MathUtils.clamp(v.group.position.z - Math.sin(h) * 5.2, -this.bounds, this.bounds);
    this.groundY = this._sampleGround(sx, sz);
    this.position.set(sx, this.groundY + this.eyeHeight, sz);
    this._resolveBuildingCollision();
    this.yaw = h + Math.PI;
    this.pitch = 0.05;
    this._applyCamera(0, false);
    return v;
  }

  getControlsInput() {
    let inputX = this.moveInput.x, inputY = this.moveInput.y;
    if (this._keys.has('KeyA') || this._keys.has('ArrowLeft')) inputX -= 1;
    if (this._keys.has('KeyD') || this._keys.has('ArrowRight')) inputX += 1;
    if (this._keys.has('KeyW') || this._keys.has('ArrowUp')) inputY += 1;
    if (this._keys.has('KeyS') || this._keys.has('ArrowDown')) inputY -= 1;
    const inputLen = Math.hypot(inputX, inputY);
    if (inputLen > 1) { inputX /= inputLen; inputY /= inputLen; }
    const isSprinting = this.sprint || this._keys.has('ShiftLeft') || this._keys.has('ShiftRight');
    return { x: inputX, y: inputY, sprint: isSprinting, len: inputLen };
  }

  _sampleGround(x, z) {
    if (this.mapManager && typeof this.mapManager._getSurfaceElevation === 'function') {
      return this.mapManager._getSurfaceElevation(x, z, 0.14);
    }
    return 0;
  }

  // Multi-pass AABB solver with minY/maxY so players never phase through walls or corners
  _resolveBuildingCollision() {
    const mm = this.mapManager;
    if (!mm || !mm.solidColliders || !mm.solidColliders.length) return;
    const r = this.playerRadius;
    const curEye = this.crouching ? this.eyeHeight * 0.62 : this.eyeHeight;
    const footY = this.position.y - curEye;
    const headY = this.position.y + 0.35;
    let px = this.position.x, pz = this.position.z;

    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (let i = 0; i < mm.solidColliders.length; i++) {
        const c = mm.solidColliders[i];
        const st = mm.physicsWorld?.structures?.get(c.id);
        if (st && st.destroyed) continue;
        const minY = c.minY ?? 0;
        const maxY = c.maxY ?? 999;

        // Completely above or below this floor chunk
        if (footY >= maxY - 1.15) {
          if (px > c.minX - r * 0.5 && px < c.maxX + r * 0.5 && pz > c.minZ - r * 0.5 && pz < c.maxZ + r * 0.5 && maxY > this.groundY) {
            this.groundY = maxY;
          }
          continue;
        }
        if (headY <= minY + 0.2) continue;

        const minX = c.minX - r, maxX = c.maxX + r;
        const minZ = c.minZ - r, maxZ = c.maxZ + r;
        if (px > minX && px < maxX && pz > minZ && pz < maxZ) {
          const penL = px - minX, penR = maxX - px, penT = pz - minZ, penB = maxZ - pz;
          const m = Math.min(penL, penR, penT, penB);
          if (m === penL) px = minX;
          else if (m === penR) px = maxX;
          else if (m === penT) pz = minZ;
          else pz = maxZ;
          moved = true;
        }
      }
      if (!moved) break;
    }

    this.position.x = THREE.MathUtils.clamp(px, -this.bounds, this.bounds);
    this.position.z = THREE.MathUtils.clamp(pz, -this.bounds, this.bounds);
  }

  updateChaseCamera(vehicle, speed, dt) {
    if (!this.enabled || !vehicle) return;
    const cDt = Math.min(dt, 0.05);
    const h = vehicle.driveHeading || 0;
    const absSpd = Math.abs(speed || 0);
    const dist = (vehicle.kind === 'truck' ? 20.5 : 14.2) + Math.min(3.8, absSpd * 0.06);
    const height = (vehicle.kind === 'truck' ? 9.8 : 6.2) + Math.min(1.4, absSpd * 0.02);
    this._camTarget.set(
      vehicle.group.position.x - Math.sin(h) * dist,
      vehicle.group.position.y + height,
      vehicle.group.position.z - Math.cos(h) * dist
    );
    this.camera.position.lerp(this._camTarget, 1 - Math.exp(-8.5 * cDt));
    this.camera.lookAt(
      vehicle.group.position.x + Math.sin(h) * 8,
      vehicle.group.position.y + 2.2,
      vehicle.group.position.z + Math.cos(h) * 8
    );
    const targetFov = this.fpsFov + Math.min(16, absSpd * 0.28);
    if (Math.abs(this.camera.fov - targetFov) > 0.15) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-6 * cDt));
      this.camera.updateProjectionMatrix();
    }
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - cDt * 2.8);
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 1.1;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.9;
    }
    this.currentSpeedKmh = Math.round(absSpd * 3.6);
  }

  getCrosshairRay(raycaster) {
    raycaster.setFromCamera(ZERO_NDC, this.camera);
    return raycaster;
  }

  update(dt) {
    if (!this.enabled || this.drivingVehicle) return;
    const cDt = Math.min(dt, 0.05);
    const { x: inputX, y: inputY, sprint: isSprinting, len: inputLen } = this.getControlsInput();
    const curEye = this.crouching ? this.eyeHeight * 0.62 : this.eyeHeight;

    this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const speed = this.moveSpeed * (this.crouching ? 0.55 : (isSprinting ? this.sprintMultiplier : 1));

    this.groundY = this._sampleGround(this.position.x, this.position.z);

    if (inputLen > 0.01) {
      const totalDx = (this._forward.x * inputY + this._right.x * inputX) * speed * cDt;
      const totalDz = (this._forward.z * inputY + this._right.z * inputX) * speed * cDt;
      // Sub-step movement so sprinting can never tunnel through a wall
      const stepDist = Math.hypot(totalDx, totalDz);
      const subSteps = Math.max(1, Math.ceil(stepDist / 0.9));
      for (let s = 0; s < subSteps; s++) {
        this.position.x = THREE.MathUtils.clamp(this.position.x + totalDx / subSteps, -this.bounds, this.bounds);
        this.position.z = THREE.MathUtils.clamp(this.position.z + totalDz / subSteps, -this.bounds, this.bounds);
        this.groundY = this._sampleGround(this.position.x, this.position.z);
        this._resolveBuildingCollision();
      }
      if (this.isGrounded) this.bobPhase += cDt * (isSprinting ? 14.5 : 9.5) * inputLen;
    } else {
      this._resolveBuildingCollision();
    }

    const wantJet = this.isJetting || (this._keys.has('Space') && !this.isGrounded && this.velocityY < 8);
    if (wantJet && this.jetFuel > 1) {
      this.velocityY = Math.min(this.jetVelocity, this.velocityY + 46 * cDt);
      this.jetFuel = Math.max(0, this.jetFuel - 34 * cDt);
      this.isGrounded = false;
    } else {
      this.velocityY -= this.gravity * cDt;
      if (this.isGrounded) this.jetFuel = Math.min(this.maxJetFuel, this.jetFuel + 28 * cDt);
    }

    const wasGrounded = this.isGrounded;
    const prevVy = this.velocityY;
    this.position.y += this.velocityY * cDt;
    const floorY = this.groundY + curEye;
    if (this.position.y <= floorY) {
      this.position.y = floorY;
      if (!wasGrounded && prevVy < -10) {
        this.landingDip = Math.min(0.85, Math.abs(prevVy) * 0.032);
        this.addShake(Math.min(0.32, Math.abs(prevVy) * 0.014));
      }
      this.velocityY = 0; this.isGrounded = true;
    } else {
      this.isGrounded = false;
    }
    this.landingDip = THREE.MathUtils.lerp(this.landingDip, 0, 1 - Math.exp(-10 * cDt));

    const targetFov = this.fpsFov + (inputLen > 0.2 && isSprinting ? 10 : 0) + (!this.isGrounded ? 6 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.15) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-7 * cDt));
      this.camera.updateProjectionMatrix();
    }

    this.currentSpeedKmh = Math.round(inputLen * speed * 3.6);
    this._applyCamera(cDt, inputLen > 0.01 && this.isGrounded, isSprinting);
  }

  _applyCamera(dt, isMoving, isSprinting = false) {
    let bobY = 0, bobX = 0;
    if (isMoving) {
      bobY = Math.sin(this.bobPhase) * (isSprinting ? 0.18 : 0.10);
      bobX = Math.cos(this.bobPhase * 0.5) * (isSprinting ? 0.08 : 0.04);
    }
    let sx = 0, sy = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.8);
      sx = (Math.random() - 0.5) * this.shake * 0.9;
      sy = (Math.random() - 0.5) * this.shake * 0.7;
    }
    this.camera.position.set(this.position.x + bobX + sx, this.position.y + bobY - this.landingDip + sy, this.position.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = 0;
  }

  _handleKeyDown(e) {
    this._keys.add(e.code);
    if (e.code === 'Space') { e.preventDefault(); this.jump(); }
    else if (e.code === 'KeyC') this.crouching = !this.crouching;
    else if ((e.code === 'KeyE' || e.code === 'KeyF') && this.onInteract) this.onInteract();
  }

  _handleKeyUp(e) { this._keys.delete(e.code); }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }
}
