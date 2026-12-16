import { Group, Scene, Vector3 } from 'three';

import { damp } from '../lib/math';
import { Effects } from './effects';
import { Road } from './road';
import { VehicleFactory, type Vehicle, type VehicleType } from './vehicles';
import {
  between,
  GEAR_SPEEDS,
  HALF_LENGTH,
  HALF_WIDTH,
  LANES,
  oneOf,
  ROAD_EDGE,
  WHEELBASE,
} from './world';

export type ChaseState = 'idle' | 'play' | 'over';

/** Why the run ended. Each has its own explanation on the game-over plate. */
export type CrashReason = 'wreck' | 'traffic' | 'police' | 'barrier';

/** What the player is asking for this frame. */
export interface DriveInput {
  /** -1 left, 1 right. */
  x: number;
  /** 1 boost, -1 brake. */
  y: number;
}

/** Something that happened this frame, for the page to turn into sound. */
export type ChaseEvent =
  | { type: 'crash'; x: number; z: number; power: number }
  | { type: 'hit'; x: number; z: number; power: number; kind: string }
  | { type: 'scrape'; x: number; z: number }
  | { type: 'squeal' }
  | { type: 'near'; z: number }
  | { type: 'shift' };

/** Where a police car is, when one is closing. */
export interface Warning {
  z: number;
  x: number;
}

const BEST_KEY = 'redline-best';

/**
 * The chase.
 *
 * The driving is a bicycle model: steering angle gives a yaw rate from the
 * wheelbase and the speed, yaw gives a sideways velocity, and a grip limit
 * caps the yaw rate so that asking for more than the tyres have just makes
 * the car slide. That is what makes it feel like a car rather than a sprite
 * -- turn-in gets lazier as you go faster, and the back steps out if you
 * throw it at a gap.
 *
 * Everything else slides past: the car stays at the origin and the world
 * moves, so `pz` is the car's position across the road and `speed` is how
 * fast the road goes by.
 */
export class Chase {
  readonly group = new Group();
  readonly road: Road;
  readonly effects: Effects;

  state: ChaseState = 'idle';

  // ---- the car
  /** Road speed, m/s. */
  speed = 0;
  /** Across the road, metres from the centre line. */
  pz = 0;
  /** Sideways velocity. */
  vz = 0;
  /** Heading, radians. */
  psi = 0;
  /** Steering angle at the front wheels. */
  delta = 0;
  yawRate = 0;
  /** 0-1, how far past the grip limit the tyres are. */
  slip = 0;
  latAcc = 0;
  lonAcc = 0;

  /** Body movement, which the page applies to the real car model. */
  roll = 0;
  pitch = 0;
  hop = 0;
  /** 0-1, camera shake. */
  shake = 0;
  /** Spin after a crash. */
  crashYaw = 0;

  gear = 1;
  rpm = 1200;
  /** 0-100. At 100 the car is wrecked. */
  damage = 0;

  // ---- the run
  /** Metres travelled. */
  dist = 0;
  /** Near-miss bonus. */
  bonus = 0;
  best = 0;
  /** The score when the run ended. */
  final = 0;
  newBest = false;
  reason: CrashReason | '' = '';
  /** Seconds since the crash, for the game-over plate's delay. */
  crashT = 0;
  /** Run clock. Negative during the countdown. */
  t = 0;

  /** Events raised this frame. Cleared at the top of every update. */
  readonly events: ChaseEvent[] = [];
  /** Set while a police car is closing in. */
  warning: Warning | null = null;

  // ---- internals
  private readonly factory: VehicleFactory;
  private readonly obstacles: Vehicle[] = [];

  /** Smoothed steering input, so the keys do not snap the wheels over. */
  private steerInput = 0;
  private rollV = 0;
  private pitchV = 0;
  private hopV = 0;
  private spinW = 0;
  private crashVz = 0;

  /** Distance travelled, for the road's markings and the city's layout. */
  private travelled = 0;
  /** Where the next obstacle is due. */
  private next = 55;
  /** How many have been spawned, for the every-seventh barrier. */
  private count = 0;
  /** Seconds until the next police car. */
  private cop = 12;
  private lastLane = -1;

  /** Cooldowns, so one long scrape is not a hundred separate hits. */
  private edgeCool = 0;
  private scrapeT = 0;
  private smokeT = 0;

  /** How far into the finale we are, 0-1. */
  private presence = 0;

  constructor(scene: Scene) {
    this.group.visible = false;
    scene.add(this.group);

    this.road = new Road(this.group);
    this.effects = new Effects(this.group);
    this.factory = new VehicleFactory();

    try {
      this.best = Number(localStorage.getItem(BEST_KEY)) || 0;
    } catch {
      // Private browsing. The best score simply does not persist.
    }

    this.road.layout(0, 0);
  }

  get score(): number {
    return Math.floor(this.dist + this.bonus);
  }

  /** Clears the road and resets every value a run starts from. */
  start(): void {
    this.clearRoad();
    this.state = 'play';
    this.dist = 0;
    // Negative: three seconds of countdown before the run begins.
    this.t = -2.4;
    this.speed = 12;
    this.next = 55;
    this.count = 0;
    this.cop = 12;
    this.lastLane = -1;
    this.reason = '';
    this.resetCar(1300);
    this.effects.clear();
  }

  stop(): void {
    this.state = 'idle';
    this.clearRoad();
    this.effects.clear();
    this.crashYaw = 0;
    this.psi = 0;
    this.delta = 0;
    this.roll = 0;
    this.pitch = 0;
    this.hop = 0;
  }

  private resetCar(rpm: number): void {
    this.steerInput = 0;
    this.pz = 0;
    this.vz = 0;
    this.psi = 0;
    this.delta = 0;
    this.yawRate = 0;
    this.slip = 0;
    this.latAcc = 0;
    this.lonAcc = 0;
    this.damage = 0;
    this.bonus = 0;
    this.shake = 0;
    this.crashT = 0;
    this.spinW = 0;
    this.crashYaw = 0;
    this.crashVz = 0;
    this.roll = 0;
    this.rollV = 0;
    this.pitch = 0;
    this.pitchV = 0;
    this.hop = 0;
    this.hopV = 0;
    this.gear = 1;
    this.rpm = rpm;
    this.edgeCool = 0;
    this.scrapeT = 0;
    this.smokeT = 0;
    this.events.length = 0;
  }

  private clearRoad(): void {
    for (const vehicle of this.obstacles) this.group.remove(vehicle);
    this.obstacles.length = 0;
    this.warning = null;
  }

  /** Which lane a position across the road is closest to. */
  private laneOf(z: number): number {
    let nearest = 0;
    LANES.forEach((lane, i) => {
      if (Math.abs(lane - z) < Math.abs(LANES[nearest] - z)) nearest = i;
    });
    return nearest;
  }

  /** Ends the run, throwing the car into a spin away from the impact. */
  private crash(reason: CrashReason, x: number, z: number, power: number): void {
    this.state = 'over';
    this.reason = reason;
    this.crashT = 0;
    this.final = this.score;
    this.newBest = this.final > this.best;

    if (this.newBest) {
      this.best = this.final;
      try {
        localStorage.setItem(BEST_KEY, String(this.best));
      } catch {
        // Nothing to do; the score still shows for this run.
      }
    }

    this.spinW = (z >= 0 ? -1 : 1) * (1.6 + power * 3.2);
    this.crashVz = this.vz * 0.6 - Math.sign(z || 1) * 2;
    this.hopV = 1.2 + power * 1.6;
    this.pitchV += (x > 0 ? -1 : 1) * 2.2 * power;
    this.rollV += -Math.sign(z || 1) * 3 * power;
    this.shake = 1;

    this.events.push({ type: 'crash', x, z, power });
    this.effects.burst(new Vector3(x, 0.6, this.pz + z), this.speed, 70, 'debris');
    this.effects.burst(new Vector3(x, 0.5, this.pz + z), this.speed, 60, 'spark');
    this.effects.puff(new Vector3(x * 0.8, 0.6, this.pz + z), 6, this.speed);
  }

  /** A knock that does damage but does not end the run -- until it does. */
  private hit(x: number, z: number, power: number, kind: string): void {
    this.damage = Math.min(100, this.damage + power * 26);
    this.shake = Math.min(1, this.shake + 0.25 + power * 0.5);
    this.rollV += -Math.sign(z) * (1.2 + power * 3);
    this.pitchV += (x > 0 ? -1 : 1) * power * 1.4;
    this.hopV += power * 0.6;

    this.events.push({ type: 'hit', x, z, power, kind });
    this.effects.burst(new Vector3(x, 0.45, this.pz + z), this.speed, 12 + power * 40, 'spark');
    if (power > 0.35) {
      this.effects.burst(new Vector3(x, 0.55, this.pz + z), this.speed, power * 16, 'debris');
    }
    if (this.damage >= 100) this.crash('wreck', x, z, 0.6);
  }

  /**
   * One frame.
   *
   * @param presence How far into the finale the page is, 0-1.
   * @returns The police warning, if one is showing.
   */
  update(dt: number, input: DriveInput, presence: number): Warning | null {
    this.presence = presence;
    this.road.uniforms.uT.value += dt;
    this.events.length = 0;
    this.edgeCool -= dt;

    if (this.state === 'play') this.drive(dt, input);
    else if (this.state === 'over') this.wreck(dt);
    else this.idle(dt, presence > 0.5);

    this.settleBody(dt);
    this.effects.update(dt, this.speed);

    this.road.uniforms.uWarn.value = damp(this.road.uniforms.uWarn.value, this.warning ? 1 : 0, 8, dt);
    if (this.warning) this.road.uniforms.uWarnZ.value = this.warning.z;

    this.travelled += this.speed * dt;
    this.road.uniforms.uOff.value = this.travelled;
    if (presence > 0.01) this.road.layout(this.travelled, presence);

    return this.warning;
  }

  // ------------------------------------------------------------ the states

  private drive(dt: number, input: DriveInput): void {
    this.t += dt;

    const running = this.t > 0;
    const age = Math.max(0, this.t);
    // The pace the traffic settles at, rising with the run.
    const cruise = Math.min(52, 20 + age * 0.4);
    // A damaged car will not pull as hard.
    const health = 1 - (this.damage / 100) * 0.3;

    let accel: number;
    if (!running) {
      // Rolling up to the line during the countdown.
      accel = (14 - this.speed) * 2;
    } else if (input.y > 0) {
      accel = Math.min(7.5 * health, (cruise + 13 - this.speed) * 2.4);
    } else if (input.y < 0) {
      accel = this.speed > 7 ? -15 : 0;
    } else {
      accel = Math.max(-4, Math.min(4.5 * health, (cruise - this.speed) * 1.3));
    }

    this.speed = Math.max(running ? 5 : 0, this.speed + accel * dt);
    this.lonAcc = damp(this.lonAcc, accel, 6, dt);
    if (running) this.dist += this.speed * dt;

    this.steer(dt, input, this.speed);
    this.shiftGears(dt, input, this.speed);
    if (running) this.checkKerbs(dt, this.speed);
    if (running) this.spawn(age);
    this.police(dt, age);
    this.traffic(dt, running, this.speed);
  }

  /**
   * The bicycle model.
   *
   * The steering target is the stick, scaled down with speed so the car is
   * not twitchy at 180, minus a self-centring term proportional to how far
   * the car is already yawed -- which is what makes it settle straight
   * after a lane change without the player having to catch it.
   */
  private steer(dt: number, input: DriveInput, speed: number): void {
    const running = this.t > 0;
    this.steerInput = damp(this.steerInput, running ? input.x : 0, 14, dt);

    const lock = 0.42 / (1 + speed / 24);
    // Self-centring fades out while the stick is held, so a deliberate
    // slide is possible.
    const freedom = 1 - Math.min(1, Math.abs(this.steerInput) * 1.6);
    const target = Math.max(
      -lock,
      Math.min(lock, this.steerInput * lock - this.psi * 0.7 * freedom),
    );
    this.delta = damp(this.delta, target, 11, dt);

    // Yaw rate the geometry asks for, and the one the tyres can actually
    // deliver: lateral grip of 9.8 m/s² divided by speed.
    const asked = (speed * Math.tan(this.delta)) / WHEELBASE;
    const limit = 9.8 / Math.max(speed, 1);

    this.slip = Math.abs(asked) > limit ? Math.min(1, (Math.abs(asked) - limit) / limit) : 0;
    this.yawRate = damp(this.yawRate, Math.max(-limit, Math.min(limit, asked)), 9, dt);
    this.psi = Math.max(-0.55, Math.min(0.55, this.psi + this.yawRate * dt));

    this.vz = speed * Math.sin(this.psi);
    this.pz += this.vz * dt;
    this.latAcc = damp(this.latAcc, speed * this.yawRate, 8, dt);
  }

  private shiftGears(dt: number, input: DriveInput, speed: number): void {
    let gear = 1;
    while (gear < GEAR_SPEEDS.length - 1 && speed > GEAR_SPEEDS[gear]) gear++;

    if (gear !== this.gear) {
      // Only an upshift dips the nose.
      if (gear > this.gear) {
        this.pitchV -= 0.5;
        this.events.push({ type: 'shift' });
      }
      this.gear = gear;
    }

    const low = GEAR_SPEEDS[gear - 1];
    const high = Math.min(GEAR_SPEEDS[gear], 60);
    this.rpm =
      1500 + Math.max(0, Math.min(1, (speed - low) / (high - low))) * 5200 + (input.y > 0 ? 300 : 0);

    // Tyre smoke while sliding, or braking hard from speed.
    this.smokeT -= dt;
    if ((this.slip > 0.35 || (input.y < 0 && speed > 16)) && this.smokeT <= 0) {
      this.smokeT = 0.09;
      this.events.push({ type: 'squeal' });
      for (const side of [-1, 1]) {
        this.effects.puff(new Vector3(-1.4, 0.15, this.pz + side * 0.8), 1, speed, 0.5);
      }
    }
  }

  /** Running wide into the kerb: a knock if you arrive fast, a scrape if not. */
  private checkKerbs(dt: number, speed: number): void {
    if (Math.abs(this.pz) <= ROAD_EDGE) return;

    const side = Math.sign(this.pz);
    const closing = Math.abs(this.vz);

    this.pz = side * ROAD_EDGE;
    // Bounced back off the kerb, pointing slightly away from it.
    this.psi = -side * Math.abs(this.psi) * 0.3;
    this.yawRate *= -0.3;

    if (closing > 3 && this.edgeCool <= 0) {
      this.edgeCool = 0.3;
      this.speed *= 0.93;
      this.hit(between(-1.2, 1.6), side * HALF_WIDTH, Math.min(1, closing / 12), 'kerb');
      return;
    }

    // Grinding along it: slower, and damage accumulating.
    this.speed -= 4 * dt;
    this.damage = Math.min(100, this.damage + dt * speed * 0.12);
    this.scrapeT -= dt;
    if (this.scrapeT <= 0) {
      this.scrapeT = 0.1;
      const x = between(-1.6, 1.8);
      this.events.push({ type: 'scrape', x, z: side * HALF_WIDTH });
      this.effects.burst(new Vector3(x, 0.3, this.pz + side * HALF_WIDTH), speed, 8, 'spark');
    }
    if (this.damage >= 100) this.crash('wreck', 0, side * HALF_WIDTH, 0.5);
  }

  /** Drops the next piece of traffic in, never twice into the same lane. */
  private spawn(age: number): void {
    if (this.dist <= this.next) return;

    let lane: number;
    do {
      lane = Math.floor(Math.random() * 4);
    } while (lane === this.lastLane);
    this.lastLane = lane;
    this.count++;

    // Every seventh is roadworks, which do not move and cannot be nudged.
    const type: VehicleType =
      this.count % 7 === 0
        ? 'barrier'
        : oneOf<VehicleType>(['car', 'car', 'car', 'van', 'van', 'truck', 'bus']);

    const vehicle = this.factory.build(type);
    vehicle.position.set(120, 0, LANES[lane]);
    vehicle.userData.v = type === 'barrier' ? 0 : this.speed * between(0.4, 0.62);
    this.group.add(vehicle);
    this.obstacles.push(vehicle);

    // The gap shortens as the run goes on.
    this.next = this.dist + Math.max(15, 34 - age * 0.22) + Math.random() * 18;
  }

  /** Sends a police car up behind, into whichever lane the player is in. */
  private police(dt: number, age: number): void {
    this.cop -= dt;
    if (this.t <= 0 || this.cop > 0) return;
    // Never two at once.
    if (this.obstacles.some((v) => v.userData.type === 'police' && v.position.x < 4)) return;

    const car = this.factory.build('police');
    car.position.set(-46, 0, LANES[this.laneOf(this.pz)]);
    this.group.add(car);
    this.obstacles.push(car);

    this.cop = Math.max(6, 13 - age * 0.07) + Math.random() * 4;
  }

  /**
   * Moves everything on the road, and resolves what the player runs into.
   *
   * Vehicles only know their own speed; each one is slowed to match anything
   * close ahead of it in the same lane, which is enough to make the traffic
   * queue up behind a slow truck rather than drive through it.
   */
  private traffic(dt: number, running: boolean, speed: number): void {
    this.warning = null;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const vehicle = this.obstacles[i];
      const data = vehicle.userData;
      let v = data.v;

      if (data.type === 'police') {
        v = this.speed + 10;
        if (vehicle.position.x < -data.hx - 2) {
          this.warning = { z: vehicle.position.z, x: vehicle.position.x };
        }
        this.factory.flash(data, this.road.uniforms.uT.value);
      }

      for (const other of this.obstacles) {
        if (other === vehicle) continue;
        if (Math.abs(other.position.z - vehicle.position.z) >= 1.4) continue;
        if (other.position.x <= vehicle.position.x) continue;
        if (other.position.x - vehicle.position.x < other.userData.hx + data.hx + 3) {
          v = Math.min(v, other.userData.v);
        }
      }
      if (data.type === 'police') data.v = v;

      // Everything moves relative to the player.
      vehicle.position.x += (v - this.speed) * dt;

      if (data.nudge) {
        vehicle.position.z += data.nudge * dt;
        data.nudge = damp(data.nudge, 0, 4, dt);
        vehicle.rotation.y = -data.nudge * 0.03;
      }

      if (vehicle.position.x < -60 || vehicle.position.x > 150) {
        this.group.remove(vehicle);
        this.obstacles.splice(i, 1);
        continue;
      }

      if (!running || this.state !== 'play') continue;
      if (this.resolve(vehicle, dt, speed)) break;
    }
  }

  /**
   * Whether the player is touching this vehicle, and what that means.
   *
   * Which axis overlaps least decides what kind of contact it is: less
   * sideways overlap than lengthways and it is a side swipe, which shoves
   * both cars apart; otherwise the player has run into the back of it, and
   * closing speed decides between a bump and the end of the run.
   */
  private resolve(vehicle: Vehicle, dt: number, speed: number): boolean {
    const data = vehicle.userData;
    data.cool = (data.cool ?? 0) - dt;

    const x = vehicle.position.x;
    const z = vehicle.position.z - this.pz;
    const overlapX = HALF_LENGTH + data.hx - Math.abs(x);
    const overlapZ = HALF_WIDTH + data.hz - Math.abs(z);

    // How close it came while alongside, for the near-miss bonus.
    if (Math.abs(x) < HALF_LENGTH + data.hx) {
      data.gap = Math.min(data.gap ?? 9, Math.abs(z) - HALF_WIDTH - data.hz);
    }

    if (overlapX <= 0 || overlapZ <= 0) {
      // Just gone past, untouched and close: 50 metres of bonus.
      if (x < -(HALF_LENGTH + data.hx) && !data.passed) {
        data.passed = true;
        if (!data.touched && data.type !== 'police' && (data.gap ?? 9) < 0.6) {
          this.bonus += 50;
          this.shake = Math.max(this.shake, 0.18);
          this.events.push({ type: 'near', z: Math.sign(z) });
        }
      }
      return false;
    }

    data.touched = true;
    const contactX = Math.max(-HALF_LENGTH, Math.min(HALF_LENGTH, x));
    const contactZ = Math.sign(z) * HALF_WIDTH;

    if (data.type === 'police') {
      this.crash('police', -HALF_LENGTH, Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, z)) * 0.5, 0.45);
      return true;
    }

    if (overlapZ < overlapX || overlapZ < 0.55) {
      // A side swipe.
      if (data.cool > 0) return false;
      data.cool = 0.4;

      const away = Math.sign(z) || 1;
      this.pz -= away * (overlapZ + 0.04);
      this.psi = -away * (0.1 + Math.abs(this.psi) * 0.3);
      this.yawRate = -away * 0.5;
      data.nudge = away * (2 + speed * 0.05);
      this.speed *= 0.93;
      this.hit(
        contactX * 0.8,
        contactZ,
        Math.min(1, 0.3 + Math.abs(this.vz) / 14 + overlapZ),
        'side',
      );
      return false;
    }

    // Into the back of it.
    const closing = this.speed - data.v;
    if (data.type === 'barrier' || closing > 8) {
      this.crash(
        data.type === 'barrier' ? 'barrier' : 'traffic',
        HALF_LENGTH,
        Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, z)) * 0.7,
        Math.min(1, 0.5 + closing / 30),
      );
      return true;
    }

    // A nudge: pushed back out and dropped to its speed.
    vehicle.position.x = HALF_LENGTH + data.hx + 0.05;
    this.speed = data.v * 0.85;
    data.cool = 0.4;
    this.hit(
      HALF_LENGTH,
      Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, z)) * 0.7,
      Math.min(1, 0.3 + closing / 10),
      'front',
    );
    return false;
  }

  /** After the crash: the car spins down to a stop, smoking. */
  private wreck(dt: number): void {
    this.crashT += dt;
    this.speed = Math.max(0, this.speed - (16 + Math.abs(this.spinW) * 2) * dt);
    this.crashYaw += this.spinW * dt;
    this.spinW = damp(this.spinW, 0, 1.5, dt);
    this.pz = Math.max(-ROAD_EDGE, Math.min(ROAD_EDGE, this.pz + this.crashVz * dt));
    this.crashVz = damp(this.crashVz, 0, 2, dt);
    this.vz = damp(this.vz, 0, 6, dt);
    this.warning = null;
    this.delta = damp(this.delta, 0, 3, dt);
    this.lonAcc = damp(this.lonAcc, -12, 6, dt);
    this.rpm = damp(this.rpm, 900, 3, dt);

    if (this.crashT < 1.2 && Math.random() < dt * 8) {
      this.effects.puff(
        new Vector3(between(0, 2), 0.7, this.pz + between(-0.6, 0.6)),
        1,
        this.speed,
        0.9,
      );
    }

    for (const vehicle of this.obstacles) {
      const data = vehicle.userData;
      if (data.type === 'police') {
        // It pulls up behind rather than driving through the wreck.
        data.v = damp(data.v, this.speed, 2, dt);
        if (vehicle.position.x > -HALF_LENGTH - data.hx - 1.5) {
          data.v = Math.min(data.v, this.speed);
        }
        this.factory.flash(data, this.road.uniforms.uT.value);
      }
      vehicle.position.x += (data.v - this.speed) * dt;
    }
  }

  /**
   * Not playing. The road still rolls gently underneath, so the finale beat
   * is a moving scene rather than a frozen one.
   */
  private idle(dt: number, visible: boolean): void {
    this.speed = damp(this.speed, visible ? 13 : 0, 1.5, dt);
    this.pz = damp(this.pz, 0, 3, dt);
    this.vz = damp(this.vz, 0, 6, dt);
    this.psi = damp(this.psi, 0, 3, dt);
    this.delta = damp(this.delta, 0, 4, dt);
    this.yawRate = 0;
    this.latAcc = damp(this.latAcc, 0, 4, dt);
    this.lonAcc = damp(this.lonAcc, 0, 4, dt);
    this.crashYaw = damp(this.crashYaw, 0, 3, dt);
    this.rpm = 1200 + this.speed * 40;
  }

  /**
   * Body movement.
   *
   * Roll and pitch are each a damped spring chasing a target set by the
   * cornering and braking forces, which gives the lean its overshoot and
   * settle. The hop is a ball under gravity that bounces once, for kerbs
   * and crashes.
   */
  private settleBody(dt: number): void {
    const rollTarget = Math.max(-0.075, Math.min(0.075, -this.latAcc * 0.0065));
    const pitchTarget = Math.max(-0.04, Math.min(0.03, this.lonAcc * 0.0032));

    this.rollV += ((rollTarget - this.roll) * 110 - this.rollV * 11) * dt;
    this.roll += this.rollV * dt;
    this.pitchV += ((pitchTarget - this.pitch) * 110 - this.pitchV * 11) * dt;
    this.pitch += this.pitchV * dt;

    this.hopV -= 9.8 * dt;
    this.hop += this.hopV * dt;
    if (this.hop < 0) {
      this.hop = 0;
      this.hopV = this.hopV < -1 ? -this.hopV * 0.3 : 0;
    }

    this.shake = damp(this.shake, 0, 3.5, dt);
  }

  /** How far into the finale the page is, for anything that needs it. */
  get fade(): number {
    return this.presence;
  }
}
