import * as THREE from 'three';

// The vehicles' lights: exactly TWO point lights, owned by the scene rather
// than by either vehicle. Each vehicle only describes where its glow should
// be (a "lamp": an anchor on the model, a color, a strength, a reach) and the
// rig copies that onto the real lights every frame.
//
// Why: every lit material on a phone is compiled for a fixed number of
// lights. If the car brought its own lights and the train brought its own,
// the pick screen (both on show) and each ride would all count differently,
// and every tile material would recompile at the switch — a visible stutter.
// With one shared pair, the count never changes.
//
// The car's siren is red OR blue, never both at once, so one lamp that swaps
// color and place does the job of two.
export function makeLamp(x, y, z) {
  const anchor = new THREE.Object3D();
  anchor.position.set(x, y, z);
  return { anchor, color: new THREE.Color(), intensity: 0, distance: 10 };
}

const OFF = null;

export class LampRig {
  constructor(scene) {
    this.lights = [0, 1].map(() => {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      scene.add(l);
      return l;
    });
    this.lamps = [OFF, OFF];
    this.bright = 1; // turns both up or down together
  }

  // which lamps drive the two lights: e.g. [car.lamps[0], train.lamps[0]]
  use(a, b = OFF) { this.lamps = [a, b]; }

  // call after the vehicles have moved and updated, before rendering
  update() {
    for (let i = 0; i < 2; i++) {
      const lamp = this.lamps[i], light = this.lights[i];
      if (!lamp || lamp.intensity <= 0) { light.intensity = 0; continue; }
      lamp.anchor.updateWorldMatrix(true, false);
      light.position.setFromMatrixPosition(lamp.anchor.matrixWorld);
      light.color.copy(lamp.color);
      light.intensity = lamp.intensity * this.bright;
      light.distance = lamp.distance;
    }
  }
}
