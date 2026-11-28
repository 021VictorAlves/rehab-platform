export interface Point3DLike {
  x: number;
  y: number;
  z?: number;
}

export class CalculateJointAngleUseCase {
  /**
   * Calculates the angle formed by three points (p1, p2 - vertex, p3).
   * Uses 3D dot product when valid `z` coordinates exist on all three points;
   * otherwise preserves the 2D planar calculation.
   */
  execute(p1: Point3DLike, p2: Point3DLike, p3: Point3DLike): number {
    const has3D =
      typeof p1.z === 'number' &&
      Number.isFinite(p1.z) &&
      typeof p2.z === 'number' &&
      Number.isFinite(p2.z) &&
      typeof p3.z === 'number' &&
      Number.isFinite(p3.z);

    if (has3D) {
      const ux = p1.x - p2.x;
      const uy = p1.y - p2.y;
      const uz = (p1.z as number) - (p2.z as number);

      const vx = p3.x - p2.x;
      const vy = p3.y - p2.y;
      const vz = (p3.z as number) - (p2.z as number);

      const magU = Math.hypot(ux, uy, uz);
      const magV = Math.hypot(vx, vy, vz);
      if (magU < 1e-6 || magV < 1e-6) {
        return 0;
      }

      const cosTheta = Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / (magU * magV)));
      const angle = (Math.acos(cosTheta) * 180.0) / Math.PI;
      return Math.round(angle);
    }

    const radians = Math.atan2(p3.y - p2.y, p3.x - p2.x) - Math.atan2(p1.y - p2.y, p1.x - p2.x);
    let angle = Math.abs((radians * 180.0) / Math.PI);

    if (angle > 180.0) {
      angle = 360.0 - angle;
    }

    return Math.round(angle);
  }
}
