// Cinderline GP — input.js
// Unified keyboard + optional mouse-steer input: smooth steering ramp,
// one-shot action flags (restart, pause, car swap) and a pointer-driven
// mouse-steer mode so desktop mouse + keyboard play is first-class.

/** Create the input controller for a canvas (keyboard + pointer). */
export function createInputController(canvas) {
  const keys = new Set();
  const controller = {
    keys,
    steer: 0,
    mouseSteer: false,
    mouseX: 0,
    mouseY: 0,
    mouseThrottle: false,
    mouseBrake: false,
    pressed: new Set(),
  };
  const keyName = (e) => e.key.length === 1 ? e.key.toLowerCase() : e.key;
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    const k = keyName(e);
    if (!keys.has(k)) controller.pressed.add(k);
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(keyName(e)));
  window.addEventListener('blur', () => keys.clear());
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    controller.mouseX = (e.clientX - rect.left) / rect.width;
    controller.mouseY = (e.clientY - rect.top) / rect.height;
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (!controller.mouseSteer) return;
    if (e.button === 0) controller.mouseThrottle = true;
    if (e.button === 2) controller.mouseBrake = true;
  });
  window.addEventListener('pointerup', (e) => {
    if (e.button === 0) controller.mouseThrottle = false;
    if (e.button === 2) controller.mouseBrake = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  return controller;
}

/** True once for a key pressed since the last sample (then cleared). */
export function wasPressed(controller, key) {
  const hit = controller.pressed.has(key);
  if (hit) controller.pressed.delete(key);
  return hit;
}

/**
 * Sample the driver input for this step: throttle/brake in [0,1], steer
 * in [-1,1] with a smooth ramp, handbrake, and one-shot actions.
 */
export function sampleDriverInput(controller, car, camera) {
  const k = controller.keys;
  let steer = 0;
  if (k.has('a') || k.has('ArrowLeft')) steer -= 1;
  if (k.has('d') || k.has('ArrowRight')) steer += 1;
  if (controller.mouseSteer) {
    // Cursor direction guides steering smoothly around screen centre.
    steer = Math.max(-1, Math.min(1, (controller.mouseX - 0.5) * 2.4));
  }
  // Smooth steering ramp toward the target (no snap).
  const target = steer;
  const rate = target === 0 ? 9 : 5;
  controller.steer += (target - controller.steer) * Math.min(1, rate * (1 / 60));
  let throttle = 0;
  if (k.has('w') || k.has('ArrowUp') || controller.mouseThrottle) throttle = 1;
  let brake = 0;
  if (k.has('s') || k.has('ArrowDown') || controller.mouseBrake) brake = 1;
  const handbrake = k.has(' ') || k.has('Spacebar');
  const actions = {
    restart: wasPressed(controller, 'r'),
    pause: wasPressed(controller, 'Escape'),
    carSwap: ['1', '2', '3'].find((n) => wasPressed(controller, n)) || null,
    toggleMouse: wasPressed(controller, 'm'),
  };
  if (actions.toggleMouse) controller.mouseSteer = !controller.mouseSteer;
  return { throttle, brake, steer: controller.steer, handbrake, actions };
}
