import { Object3D, Raycaster, Vector2, type Camera, type Mesh } from 'three';

/** Below this opacity a surface is too faint to be a sensible pick target. */
const MIN_OPACITY = 0.25;

/**
 * Finds the part under the pointer.
 *
 * Only surfaces that are actually legible can be picked: a mesh hidden by
 * its own flag, by an ancestor, or faded nearly to nothing is skipped, so
 * clicking a glass body in x-ray reaches the organs behind it rather than
 * selecting the invisible panel in front.
 */
export class Picker {
  private readonly raycaster = new Raycaster();
  private readonly point = new Vector2();

  constructor(private readonly root: Object3D) {}

  /** The glossary key under the given client coordinates, or null. */
  pick(clientX: number, clientY: number, camera: Camera): string | null {
    this.point.set((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.point, camera);

    for (const hit of this.raycaster.intersectObject(this.root, true)) {
      const mesh = hit.object as Mesh;
      const key = mesh.userData.pick as string | undefined;
      if (!key || !mesh.visible) continue;

      let ancestorsVisible = true;
      mesh.traverseAncestors((ancestor) => {
        if (!ancestor.visible) ancestorsVisible = false;
      });
      if (!ancestorsVisible) continue;

      const opacity = (mesh.material as { opacity?: number }).opacity ?? 1;
      if (opacity < MIN_OPACITY) continue;

      return key;
    }

    return null;
  }
}
