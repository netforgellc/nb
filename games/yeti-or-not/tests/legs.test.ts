import * as THREE from 'three';
import { expect, test } from 'vitest';
import { stand } from '../src/models';

test('legs are straight again after a fall, however twisted they were', () => {
  const leg = () => {
    const body = new THREE.Group();
    const thigh = new THREE.Group();
    const shin = new THREE.Group();
    const ski = new THREE.Group();
    thigh.position.set(0.13, -0.08, 0);
    shin.position.set(0, -0.4, 0);
    ski.position.set(0.18, -0.88, 0);
    body.add(thigh, ski);
    thigh.add(shin);
    return { thigh, shin, ski };
  };
  const [fresh, fallen] = [leg(), leg()];
  fallen.shin.quaternion.set(0.3, 0.5, -0.6, 0.55).normalize();
  fallen.thigh.quaternion.set(-0.2, 0.7, 0.4, 0.3).normalize();
  stand(fresh);
  stand(fallen);
  expect(fallen.shin.quaternion.angleTo(fresh.shin.quaternion)).toBeLessThan(1e-3);
  expect(fallen.thigh.quaternion.angleTo(fresh.thigh.quaternion)).toBeLessThan(1e-3);
});
