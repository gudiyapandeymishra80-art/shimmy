import * as THREE from 'three';

export class CameraController {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {HTMLElement} domElement
   */
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;

    this.target = new THREE.Vector3(0, 6, 0);
    this.desiredTarget = new THREE.Vector3(0, 6, 0);
    this.radius = 88;
    this.minRadius = 32;
    this.maxRadius = 155;
    this.theta = Math.PI * 0.25;
    this.phi = 0.88;
    this.minPhi = 0.28;
    this.maxPhi = 1.38;

    this.trauma = 0;
    this.shakeOffset = new THREE.Vector3();
    this.timeScale = 1.0;
    this.slowMoTimer = 0;

    this.followEnabled = false;
    this.followTarget = null;
    this._followOffset = new THREE.Vector3(24, 18, 28);
    this._desiredCamPos = new THREE.Vector3();
    this._lookAtVec = new THREE.Vector3();

    this.pointers = new Map();
    this.prevPinchDist = null;
    this.didDrag = false;
    this.downX = 0;
    this.downY = 0;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onWheel = this._handleWheel.bind(this);

    domElement.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    domElement.addEventListener('wheel', this._onWheel, { passive: false });

    this.update(0.016);
  }

  _handlePointerDown(e) {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.didDrag = false;
      this.downX = e.clientX;
      this.downY = e.clientY;
    } else if (this.pointers.size === 2) {
      this.didDrag = true;
      this.prevPinchDist = this._getPinchDistance();
    }
  }

  _handlePointerMove(e) {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    if (this.pointers.size === 1) {
      const totalMove = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      if (totalMove > 10) {
        this.didDrag = true;
      }
      if (this.didDrag) {
        this.theta -= dx * 0.0065;
        this.phi = Math.max(this.minPhi, Math.min(this.maxPhi, this.phi - dy * 0.0055));
      }
    } else if (this.pointers.size === 2) {
      this.didDrag = true;
      const dist = this._getPinchDistance();
      if (this.prevPinchDist !== null) {
        const delta = this.prevPinchDist - dist;
        this.radius = Math.max(
          this.minRadius,
          Math.min(this.maxRadius, this.radius + delta * 0.22)
        );
      }
      this.prevPinchDist = dist;
    }
  }

  _handlePointerUp(e) {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) {
      this.prevPinchDist = null;
    }
  }

  _handleWheel(e) {
    e.preventDefault();
    this.radius = Math.max(
      this.minRadius,
      Math.min(this.maxRadius, this.radius + e.deltaY * 0.06)
    );
  }

  _getPinchDistance() {
    const pts = Array.from(this.pointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  wasDragGesture() {
    return this.didDrag;
  }

  addTrauma(amount) {
    this.trauma = Math.min(1.0, this.trauma + amount);
  }

  triggerSlowMo(duration = 1.15, scale = 0.34) {
    this.slowMoTimer = Math.max(this.slowMoTimer, duration);
    this.timeScale = Math.min(this.timeScale, scale);
  }

  setFollowEnabled(enabled) {
    this.followEnabled = Boolean(enabled);
  }

  setFollowTarget(vec3OrNull) {
    this.followTarget = vec3OrNull;
  }

  resetView() {
    this.desiredTarget.set(0, 6, 0);
    this.radius = 88;
    this.theta = Math.PI * 0.25;
    this.phi = 0.88;
  }

  update(rawDelta) {
    const dt = Math.min(rawDelta, 0.05);

    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= dt;
      if (this.slowMoTimer <= 0) {
        this.slowMoTimer = 0;
      }
    } else {
      this.timeScale += (1.0 - this.timeScale) * Math.min(1, dt * 4.5);
    }

    if (this.followEnabled && this.followTarget) {
      this._desiredCamPos.copy(this.followTarget).add(this._followOffset);
      this.camera.position.lerp(this._desiredCamPos, Math.min(1, dt * 7.5));
      this._lookAtVec.copy(this.followTarget);
      this.target.lerp(this._lookAtVec, Math.min(1, dt * 8.0));
    } else {
      this.target.lerp(this.desiredTarget, Math.min(1, dt * 5.0));
      const sinPhi = Math.sin(this.phi);
      this._desiredCamPos.set(
        this.target.x + this.radius * sinPhi * Math.sin(this.theta),
        this.target.y + this.radius * Math.cos(this.phi),
        this.target.z + this.radius * sinPhi * Math.cos(this.theta)
      );
      this.camera.position.lerp(this._desiredCamPos, Math.min(1, dt * 8.5));
    }

    if (this.trauma > 0) {
      const shake = this.trauma * this.trauma * 2.8;
      this.shakeOffset.set(
        (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake
      );
      this.camera.position.add(this.shakeOffset);
      this.trauma = Math.max(0, this.trauma - dt * 1.45);
    }

    this.camera.lookAt(this.target);
    return this.timeScale;
  }

  dispose() {
    this.domElement.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    this.domElement.removeEventListener('wheel', this._onWheel);
    this.pointers.clear();
  }
}
