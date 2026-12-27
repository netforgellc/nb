// Freeing models that have just been replaced.
import * as THREE from 'three';

/**
 * Take everything out of a group, and free it once its replacement has been drawn. Freed any sooner, the browser would
 * throw its shaders away and have to build the same ones again, which stops the game for a moment.
 */
export function clearLater(group: THREE.Group): void {
  const old: THREE.Mesh[] = [];
  group.traverse((o) => void (o instanceof THREE.Mesh && old.push(o)));
  group.clear();
  const free = () => {
    for (const o of old) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    }
  };
  requestAnimationFrame(() => requestAnimationFrame(free));
}
