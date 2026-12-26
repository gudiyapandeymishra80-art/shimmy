import * as THREE from 'three';

const ZERO_NDC = new THREE.Vector2(0, 0);

export class FirstPersonController {
  constructor(camera, options = {}) {
    this.camera = camera;
    this.eyeHeight = options.eyeHeight ?? 2.2;
    this.moveSpeed = options.moveSpeed ?? 22;
    this.sprintMultiplier = options.sprintMultiplier ?? 1.75;
    this.jumpVelocity = options.jumpVelocity ?? 11;
    this.gravity = options.gravity ?? 28;
    this.lookSensitivity = options.lookSensitivity ?? 0.0045;
    this.bounds = options.bounds ?? 340;
    this.fpsFov = options.fpsFov ?? 68;
    this.savedFov = camera.fov;

    this.enabled = false;
    this.yaw = 0;
    this.pitch = 0.06;
    this.position = new THREE.Vector3(0, this.eyeHeight, 44);
    this.velocityY = 0;
    this.isGrounded = true;

    this.moveInput = { x: 0, y: 0 };
    this.sprint = false;
    this.bobPhase = 0;
    this.shake = 0;
    this.drivingVehicle = null;
    this.currentSpeedKmh = 0;
    this.onInteract = options.onInteract || null;

    this._keys = new Set();
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
  }

  enable(startPos = null, lookAtPos = null) {
    if (!this.enabled) {
      this.savedFov = this.camera.fov;
    }
    this.enabled = true;
    this.camera.fov = this.fpsFov;
    this.camera.rotation.order = 'YXZ';
    this.camera.updateProjectionMatrix();

    if (startPos) {
      this.position.set(startPos.x, this.eyeHeight, startPos.z);
    } else {
      this.position.set(0, this.eyeHeight, 44);
    }
    this.velocityY = 0;
    this.isGrounded = true;

    if (lookAtPos) {
      const dx = lookAtPos.x - this.position.x;
      const dz = lookAtPos.z - this.position.z;
      this.yaw = Math.atan2(-dx, -dz);
      this.pitch = 0.08;
    }

    this.moveInput.x = 0;
    this.moveInput.y = 0;
    this.sprint = false;
    this.drivingVehicle = null;
    this.currentSpeedKmh = 0;
    this._keys.clear();

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    this._applyCamera(0);
  }

  disable() {
    if (!this.enabled) return;
    this.enabled = false;
    this.camera.fov = this.savedFov;
    this.camera.updateProjectionMatrix();
    this._keys.clear();
    this.moveInput.x = 0;
    this.moveInput.y = 0;
    this.sprint = false;
    this.drivingVehicle = null;
    this.currentSpeedKmh = 0;

    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  setMoveInput(x, y) {
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      this.moveInput.x = x / mag;
      this.moveInput.y = y / mag;
    } else {
      this.moveInput.x = x;
      this.moveInput.y = y;
    }
  }

  setSprint(flag) {
    this.sprint = Boolean(flag);
  }

  jump() {
    if (this.enabled && this.isGrounded) {
      this.velocityY = this.jumpVelocity;
      this.isGrounded = false;
    }
  }

  applyLookDelta(dx, dy) {
    if (!this.enabled) return;
    this.yaw -= dx * this.lookSensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - dy * this.lookSensitivity,
      -1.32,
      1.32
    );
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
    const sideX = Math.cos(h);
    const sideZ = -Math.sin(h);
    this.position.set(
      THREE.MathUtils.clamp(v.group.position.x + sideX * 5.2, -this.bounds, this.bounds),
      this.eyeHeight,
      THREE.MathUtils.clamp(v.group.position.z + sideZ * 5.2, -this.bounds, this.bounds)
    );
    this.yaw = h + Math.PI;
    this.pitch = 0.05;
    this._applyCamera(0);
    return v;
  }

  getControlsInput() {
    let inputX = this.moveInput.x;
    let inputY = this.moveInput.y;
    if (this._keys.has('KeyA') || this._keys.has('ArrowLeft')) inputX -= 1;
    if (this._keys.has('KeyD') || this._keys.has('ArrowRight')) inputX += 1;
    if (this._keys.has('KeyW') || this._keys.has('ArrowUp')) inputY += 1;
    if (this._keys.has('KeyS') || this._keys.has('ArrowDown')) inputY -= 1;
    const inputLen = Math.hypot(inputX, inputY);
    if (inputLen > 1) { inputX /= inputLen; inputY /= inputLen; }
    const isSprinting = this.sprint || this._keys.has('ShiftLeft') || this._keys.has('ShiftRight');
    return { x: inputX, y: inputY, sprint: isSprinting, len: inputLen };
  }

  updateChaseCamera(vehicle, speed, dt) {
    if (!this.enabled || !vehicle) return;
    const clampedDt = Math.min(dt, 0.05);
    const h = vehicle.driveHeading || 0;
    const dist = vehicle.kind === 'truck' ? 20 : 14.5;
    const height = vehicle.kind === 'truck' ? 9.5 : 6.4;
    const targetPos = new THREE.Vector3(
      vehicle.group.position.x - Math.sin(h) * dist,
      vehicle.group.position.y + height,
      vehicle.group.position.z - Math.cos(h) * dist
    );
    const alpha = Math.min(1, clampedDt * 8.5);
    this.position.lerp(targetPos, alpha);
    const lookTarget = new THREE.Vector3(
      vehicle.group.position.x + Math.sin(h) * 14,
      vehicle.group.position.y + 2.2,
      vehicle.group.position.z + Math.cos(h) * 14
    );
    this.camera.position.copy(this.position);
    this.camera.lookAt(lookTarget);
    const targetFov = this.fpsFov + Math.min(14, Math.abs(speed) * 0.24);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, clampedDt * 7);
      this.camera.updateProjectionMatrix();
    }
    this.currentSpeedKmh = Math.round(Math.abs(speed) * 2.4);
  }

  getAimRay(raycaster) {
    raycaster.setFromCamera(ZERO_NDC, this.camera);
    return raycaster;
  }

  _handleKeyDown(e) {
    this._keys.add(e.code);
    if (e.code === 'Space') {
      this.jump();
    } else if ((e.code === 'KeyE' || e.code === 'KeyF') && this.onInteract) {
      this.onInteract();
    }
  }

  _handleKeyUp(e) {
    this._keys.delete(e.code);
  }

  update(dt) {
    if (!this.enabled) return;
    const clampedDt = Math.min(dt, 0.05);

    let inputX = this.moveInput.x;
    let inputY = this.moveInput.y;

    if (this._keys.has('KeyA') || this._keys.has('ArrowLeft')) inputX -= 1;
    if (this._keys.has('KeyD') || this._keys.has('ArrowRight')) inputX += 1;
    if (this._keys.has('KeyW') || this._keys.has('ArrowUp')) inputY += 1;
    if (this._keys.has('KeyS') || this._keys.has('ArrowDown')) inputY -= 1;

    const inputLen = Math.hypot(inputX, inputY);
    if (inputLen > 1) {
      inputX /= inputLen;
      inputY /= inputLen;
    }

    const isSprinting = this.sprint || this._keys.has('ShiftLeft') || this._keys.has('ShiftRight');
    const speed = this.moveSpeed * (isSprinting ? this.sprintMultiplier : 1);

    this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    this.position.addScaledVector(this._forward, inputY * speed * clampedDt);
    this.position.addScaledVector(this._right, inputX * speed * clampedDt);

    this.position.x = THREE.MathUtils.clamp(this.position.x, -this.bounds, this.bounds);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -this.bounds, this.bounds);

    if (!this.isGrounded || this.velocityY > 0) {
      this.velocityY -= this.gravity * clampedDt;
      this.position.y += this.velocityY * clampedDt;
      if (this.position.y <= this.eyeHeight) {
        this.position.y = this.eyeHeight;
        this.velocityY = 0;
        this.isGrounded = true;
      }
    }

    const moving = inputLen > 0.12 && this.isGrounded;
    if (moving) {
      this.bobPhase += clampedDt * (isSprinting ? 13 : 9);
    }

    this.shake = Math.max(0, this.shake - clampedDt * 2.4);
    const bobOffset = moving ? Math.sin(this.bobPhase) * 0.11 : 0;
    this._applyCamera(bobOffset);
  }

  _applyCamera(bobOffset) {
    const shakeMag = this.shake * this.shake * 0.45;
    const sx = (Math.random() * 2 - 1) * shakeMag;
    const sy = (Math.random() * 2 - 1) * shakeMag;

    this.camera.position.set(
      this.position.x + sx,
      this.position.y + bobOffset + sy,
      this.position.z
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = 0;
  }

  dispose() {
    this.disable();
  }
}
