import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { classifyDrag, draggedLevel, nextResizeMode, nextSpeed, swipeSeconds, tapZone, volumeStart } from '../gestures.ts';

const W = 800;
const H = 360;

describe('player gestures', () => {
  it('splits the screen into back, centre and forward', () => {
    assert.deepEqual([tapZone(100, W), tapZone(400, W), tapZone(700, W)], ['back', 'center', 'forward']);
  });

  it('tells seeking, brightness and volume apart', () => {
    assert.equal(classifyDrag(400, 180, 40, 5, W, H), 'seek');
    assert.equal(classifyDrag(100, 180, 5, 60, W, H), 'brightness');
    assert.equal(classifyDrag(700, 180, 5, -60, W, H), 'volume');
    assert.equal(classifyDrag(400, 180, 5, 60, W, H), null);
    assert.equal(classifyDrag(10, 180, 40, 0, W, H), null); // back-gesture edge
    assert.equal(classifyDrag(100, 20, 0, 60, W, H), null); // top strip
    assert.equal(classifyDrag(100, 180, 0, 12, W, H), null); // not far enough yet
    assert.equal(classifyDrag(100, 60, 0, 20, W, H), 'brightness'); // most of the height works
  });

  it('scales a swipe by the length of the video and stays inside it', () => {
    assert.equal(swipeSeconds(W, W, 600, 0), 60);
    assert.equal(swipeSeconds(W / 2, W, 2400, 0), 45);
    assert.equal(swipeSeconds(W, W, 7200, 0), 120);
    assert.equal(swipeSeconds(-W, W, 600, 20), -20);
    assert.equal(swipeSeconds(W, W, 600, 590), 10);
  });

  it('covers every level in three quarters of the height', () => {
    assert.ok(Math.abs(draggedLevel(0.2, -H * 0.375, H) - 0.7) < 1e-9);
    assert.equal(draggedLevel(0.2, H, H), 0);
  });

  it('continues a volume swipe between the steps of the phone', () => {
    assert.equal(volumeStart(7 / 15, 0.48, 15), 0.48);
    assert.equal(volumeStart(10 / 15, 0.48, 15), 10 / 15); // changed with the volume keys
    assert.equal(volumeStart(0.4, null, 15), 0.4);
  });

  it('cycles speed and resize', () => {
    assert.deepEqual([nextSpeed(1), nextSpeed(2)], [1.25, 1]);
    assert.deepEqual([nextResizeMode('contain'), nextResizeMode('cover')], ['fill', 'contain']);
  });
});
