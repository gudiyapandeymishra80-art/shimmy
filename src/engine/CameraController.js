import * as THREE from 'three';

export class CameraController {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;

    this.target = new THREE.Vector3(0, 6, 0);
    this.desiredTarget = new THREE.Vector3(0, 6, 0);
    this.radius = 105;
    this.minRadius = 26;
    this.maxRadius = 210;
    this.theta = Math.PI * 0.25;
    this.phi = 0.88;
    this.minPhi = 0.26;
    this.maxPhi = 1.4;
    this.panLimit = 140;
    this.panMode = false;

    this.trauma = 0;
    this.shakeOffset = new THREE.Vector3();
    this.timeScale = 1.0;
    this.slowMoTimer = 0;

    this.followEnabled = false;
    this.followTarget = null;
    this._followOffset = new THREE.Vector3(24, 18, 28);
    this._desiredCamPos = new THREE.Vector3();
    this._lookAtVec = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._forward = new THREE.Vector3();

    this.pointers = new Map();
    this.prevPinchDist = null;
    this.prevMid = null;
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

  _panByPixels(dx, dy) {
    const scale = this.radius * 0.0022;
    this._forward.set(-Math.sin(this.theta), 0, -Math.cos(this.theta));
    this._right.set(Math.cos(this.theta), 0, -Math.sin(this.theta));
    this.desiredTarget.addScaledVector(this._right, -dx * scale);
    this.desiredTarget.addScaledVector(this._forward, dy * scale);
    this.desiredTarget.x = Math.max(-this.panLimit, Math.min(this.panLimit, this.desiredTarget.x));
    this.desiredTarget.z = Math.max(-this.panLimit, Math.min(this.panLimit, this.desiredTarget.z));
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
      this.prevMid = this._getMidpoint();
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
      if (Math.hypot(e.clientX - this.downX, e.clientY - this.downY) > 10) this.didDrag = true;
      if (this.didDrag) {
        if (this.panMode) {
          this._panByPixels(dx, dy);
        } else {
          this.theta -= dx * 0.0065;
          this.phi = Math.max(this.minPhi, Math.min(this.maxPhi, this.phi - dy * 0.0055));
        }
      }
    } else if (this.pointers.size === 2) {
      this.didDrag = true;
      const dist = this._getPinchDistance();
      if (this.prevPinchDist !== null) {
        this.radius = Math.max(this.minRadius, Math.min(this.maxRadius, this.radius + (this.prevPinchDist - dist) * 0.25));
      }
      this.prevPinchDist = dist;

      const mid = this._getMidpoint();
      if (this.prevMid) {
        this._panByPixels(mid.x - this.prevMid.x, mid.y - this.prevMid.y);
      }
      this.prevMid = mid;
    }
  }

  _handlePointerUp(e) {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) {
      this.prevPinchDist = null;
      this.prevMid = null;
    }
  }

  _handleWheel(e) {
    e.preventDefault();
    this.radius = Math.max(this.minRadius, Math.min(this.maxRadius, this.radius + e.deltaY * 0.08));
  }

  _getPinchDistance() {
    const pts = Array.from(this.pointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  _getMidpoint() {
    const pts = Array.from(this.pointers.values());
    if (pts.length < 2) return null;
    return { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
  }

  setPanMode(enabled) { this.panMode = Boolean(enabled); }
  wasDragGesture() { return this.didDrag; }
  addTrauma(amount) { this.trauma = Math.min(1.0, this.trauma + amount); }
  triggerSlowMo(duration = 1.0, scale = 0.36) {
    this.slowMoTimer = Math.max(this.slowMoTimer, duration);
    this.timeScale = Math.min(this.timeScale, scale);
  }
  setFollowEnabled(enabled) { this.followEnabled = Boolean(enabled); }
  setFollowTarget(vec3OrNull) { this.followTarget = vec3OrNull; }
  resetView() {
    this.desiredTarget.set(0, 6, 0);
    this.radius = 105;
    this.theta = Math.PI * 0.25;
    this.phi = 0.88;
  }

  update(rawDelta) {
    const dt = Math.min(rawDelta, 0.05);
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= dt;
      if (this.slowMoTimer <= 0) this.slowMoTimer = 0;
    } else {
      this.timeScale += (1.0 - this.timeScale) * Math.min(1, dt * 4.5);
    }

    if (this.followEnabled && this.followTarget) {
      this._desiredCamPos.copy(this.followTarget).add(this._followOffset);
      this.camera.position.lerp(this._desiredCamPos, Math.min(1, dt * 7.5));
      this._lookAtVec.copy(this.followTarget);
      this.target.lerp(this._lookAtVec, Math.min(1, dt * 8.0));
    } else {
      this.target.lerp(this.desiredTarget, Math.min(1, dt * 8.5));
      const sinPhi = Math.sin(this.phi);
      this._desiredCamPos.set(
        this.target.x + this.radius * sinPhi * Math.sin(this.theta),
        this.target.y + this.radius * Math.cos(this.phi),
        this.target.z + this.radius * sinPhi * Math.cos(this.theta)
      );
      this.camera.position.lerp(this._desiredCamPos, Math.min(1, dt * 9.0));
    }

    if (this.trauma > 0) {
      const shake = this.trauma * this.trauma * 2.8;
      this.shakeOffset.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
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
