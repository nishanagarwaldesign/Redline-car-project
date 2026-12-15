import { Object3D, Vector3, type Mesh } from 'three';

export interface Axle {
  /** The wheel's geometric centre, in world space. */
  readonly centre: Vector3;
  /** Unit vector along the axle, in world space, pointing towards +Z. */
  readonly axis: Vector3;
}

/**
 * Works out a wheel's axle from its geometry alone.
 *
 * The model carries no axle metadata, and the wheels are not axis-aligned,
 * so the axle has to be measured. A wheel is a flat disc: its vertices vary
 * a lot in the two directions across the face and very little along the
 * axle. The direction of least variance is therefore the axle, which is the
 * eigenvector of the smallest eigenvalue of the vertex covariance matrix.
 *
 * Brake pads are excluded because they do not rotate with the wheel and
 * would skew the fit. Every second vertex is enough for a stable answer and
 * halves the work on a 640k-vertex model.
 */
export function measureAxle(wheel: Object3D): Axle {
  wheel.updateMatrixWorld(true);

  const points: Vector3[] = [];
  const mean = new Vector3();
  const scratch = new Vector3();

  wheel.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh || /BrakePad/.test(mesh.name)) return;

    const position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i += 2) {
      scratch.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      points.push(scratch.clone());
      mean.add(scratch);
    }
  });

  mean.divideScalar(points.length || 1);

  // Covariance of the centred points.
  const covariance = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const point of points) {
    const d = [point.x - mean.x, point.y - mean.y, point.z - mean.z];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) covariance[row][col] += d[row] * d[col];
    }
  }

  // Power iteration on (trace * I - covariance) converges on the eigenvector
  // of the *smallest* eigenvalue of covariance, which is the axle.
  const trace = covariance[0][0] + covariance[1][1] + covariance[2][2];
  let axis = [0, 0, 1];
  for (let step = 0; step < 80; step++) {
    const next = [0, 1, 2].map(
      (row) =>
        trace * axis[row] -
        (covariance[row][0] * axis[0] + covariance[row][1] * axis[1] + covariance[row][2] * axis[2]),
    );
    const length = Math.hypot(...next) || 1;
    axis = next.map((component) => component / length);
  }

  const direction = new Vector3(...axis);
  if (direction.z < 0) direction.negate();

  // The mean sits at the centroid of the sampled vertices, which is not quite
  // the centre of the wheel. Re-centre it inside the bounding box measured in
  // the wheel's own three axes: along the axle, and the two across the face.
  const across = new Vector3(1, 0, 0).projectOnPlane(direction).normalize();
  const up = new Vector3().crossVectors(direction, across);

  const span = (basis: Vector3) => {
    let min = Infinity;
    let max = -Infinity;
    for (const point of points) {
      const distance = scratch.copy(point).sub(mean).dot(basis);
      min = Math.min(min, distance);
      max = Math.max(max, distance);
    }
    return (min + max) / 2;
  };

  const centre = mean
    .clone()
    .addScaledVector(direction, span(direction))
    .addScaledVector(across, span(across))
    .addScaledVector(up, span(up));

  return { centre, axis: direction };
}
