import * as THREE from 'three';
import { MAX_LAT, ROAD_HALF } from './track.js?v=2';

export const CHECKPOINTS = [0.12, 0.24, 0.36, 0.5, 0.62, 0.74, 0.86];

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function wrapDelta(a, b) {
  let d = a - b;
  while (d > 0.5) d -= 1;
  while (d < -0.5) d += 1;
  return d;
}

export class PlayerCar {
  constructor(track) {
    this.track = track;
    this.pos = new THREE.Vector3();
    this.reset();
  }
  reset() {
    this.u = 0.004;
    this.lateral = 0;
    this.worldYaw = this.track.yawAt(this.u);
    this.speed = 0;
    this.slip = 0;
    this.steer = 0;
    this.boostFuel = 100;
    this.boosting = false;
    this.driftAmount = 0;
    this.offRoad = false;
    this.wallHit = false;
    this.nextCp = 0;
    this.lapTime = 0;
    this.bestLap = Infinity;
    this.topSpeed = 0;
    this.finished = false;
    this.lap = 1;
    this.pitch = 0;
    this.roll = 0;
    this.updateTransform();
  }
  update(dt, input) {
    const t = this.track;
    const prevU = this.u;
    this.wallHit = false;

    // Steering input: +1 = right (decreases yaw because track right = tangent x UP)
    const targetSteer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.steer += (targetSteer - this.steer) * Math.min(1, dt * 9);
    const handbrake = !!input.drift;
    this.boosting = !!input.boost && this.boostFuel > 2 && input.gas;
    this.offRoad = Math.abs(this.lateral) > ROAD_HALF;

    const maxSpeed = this.boosting ? 102 : 78;
    const accel = this.boosting ? 82 : 50;
    let a = 0;
    if (input.gas) a += accel;
    if (input.brake) a -= this.speed > 1 ? 72 : 24;
    a -= 0.25 * this.speed + 0.004 * this.speed * Math.abs(this.speed);
    if (this.offRoad) a -= Math.sign(this.speed) * 16;
    if (handbrake && Math.abs(this.speed) > 5) a -= Math.sign(this.speed) * 10;
    this.speed = THREE.MathUtils.clamp(this.speed + a * dt, -18, maxSpeed);
    if (!input.gas && !input.brake && Math.abs(this.speed) < 0.4) this.speed = 0;

    const steerRate = 2.35 * (0.38 + 0.62 * Math.min(1, Math.abs(this.speed) / 28)) * (handbrake ? 1.45 : 1);
    this.worldYaw -= this.steer * steerRate * dt * (this.speed >= 0 ? 1 : -1);

    const headingOffset = normAngle(this.worldYaw - t.yawAt(this.u));
    const vAlong = Math.cos(headingOffset) * this.speed;
    const vLat = -Math.sin(headingOffset) * this.speed;

    const targetSlip = handbrake ? -this.steer * Math.abs(this.speed) * 0.32 : 0;
    this.slip += (targetSlip - this.slip) * Math.min(1, dt * (handbrake ? 3.2 : 5.5));
    this.driftAmount = THREE.MathUtils.clamp((Math.abs(this.slip) + Math.abs(headingOffset) * Math.abs(this.speed) * 0.3) / 11, 0, 1);

    this.u += (vAlong * dt) / t.totalLength;
    this.u = ((this.u % 1) + 1) % 1;
    this.lateral += (vLat + this.slip) * dt;

    if (Math.abs(this.lateral) > MAX_LAT) {
      this.lateral = Math.sign(this.lateral) * MAX_LAT;
      this.speed *= Math.exp(-3.2 * dt);
      this.slip *= -0.25;
      // Gentle slide along the barrier; steering can still pull the car back onto the road
      const trackYaw = t.yawAt(this.u);
      this.worldYaw = trackYaw + normAngle(this.worldYaw - trackYaw) * 0.985;
      this.wallHit = true;
    }

    if (this.boosting) this.boostFuel = Math.max(0, this.boostFuel - 30 * dt);
    else this.boostFuel = Math.min(100, this.boostFuel + (this.driftAmount > 0.25 ? 21 : 9.5) * dt);

    // Checkpoints & lap completion
    if (!this.finished) {
      this.lapTime += dt;
      if (this.nextCp < CHECKPOINTS.length && prevU < CHECKPOINTS[this.nextCp] && this.u >= CHECKPOINTS[this.nextCp]) {
        this.nextCp++;
      }
      if (prevU > 0.9 && this.u < 0.1 && this.nextCp >= CHECKPOINTS.length) {
        this.bestLap = Math.min(this.bestLap, this.lapTime);
        this.finished = true;
      }
    }
    this.topSpeed = Math.max(this.topSpeed, this.speed);
    this.updateTransform();
    return { wallHit: this.wallHit, finished: this.finished, prevU, u: this.u };
  }
  updateTransform() {
    const t = this.track;
    t.worldPos(this.u, this.lateral, this.pos);
    const ahead = t.worldPos(this.u + 0.002, this.lateral);
    const behind = t.worldPos(this.u - 0.002, this.lateral);
    const dy = ahead.y - behind.y;
    const slope = Math.atan2(dy, 0.004 * t.totalLength);
    this.pitch = THREE.MathUtils.lerp(this.pitch, -slope, 0.2);
    this.roll = THREE.MathUtils.lerp(this.roll, this.steer * 0.055 + this.slip * 0.006, 0.15);
  }
  applyToMesh(mesh) {
    mesh.position.copy(this.pos);
    mesh.rotation.set(this.pitch, this.worldYaw, this.roll);
  }
}

export class AICar {
  constructor(track, opts) {
    this.track = track;
    this.name = opts.name;
    this.baseSpeed = opts.baseSpeed;
    this.lane = opts.lane;
    this.phase = opts.phase;
    this.car = opts.car;
    this.reset();
  }
  reset() {
    this.u = (0.006 + this.phase * 0.003) % 1;
    this.lateral = this.lane;
    this.speed = 0;
    this.yaw = this.track.yawAt(this.u);
    this.finished = false;
    this.finishTime = 0;
    this.applyToMesh();
  }
  update(dt, raceTime) {
    const t = this.track;
    const curv = t.curvatureAt(this.u + 0.015);
    const target = THREE.MathUtils.clamp(this.baseSpeed - curv * 2100, 36, this.baseSpeed);
    this.speed += (target - this.speed) * Math.min(1, dt * 1.6);
    const prevU = this.u;
    this.u = (this.u + (this.speed * dt) / t.totalLength) % 1;
    const desiredLat = this.lane + Math.sin(this.u * 34 + this.phase * 2) * 1.2;
    this.lateral += (desiredLat - this.lateral) * Math.min(1, dt * 2.5);
    this.yaw = t.yawAt(this.u + 0.004) - Math.atan2((desiredLat - this.lateral) * 0.4, Math.max(10, this.speed));
    if (prevU > 0.9 && this.u < 0.1) { this.finished = true; this.finishTime = raceTime; }
    this.applyToMesh();
  }
  applyToMesh() {
    this.track.worldPos(this.u, this.lateral, this.car.group.position);
    const ahead = this.track.worldPos(this.u + 0.002, this.lateral);
    const behind = this.track.worldPos(this.u - 0.002, this.lateral);
    const slope = Math.atan2(ahead.y - behind.y, 0.004 * this.track.totalLength);
    this.car.group.rotation.set(-slope, this.yaw, 0);
    this.car.update(0.016, this.speed, 0, false, false);
  }
}
