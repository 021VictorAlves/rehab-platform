export class CalculateJointAngleUseCase {
  /**
   * Calculates the angle formed by three points (p1, p2 - vertex, p3).
   */
  execute(p1: { x: number, y: number }, p2: { x: number, y: number }, p3: { x: number, y: number }): number {
    const radians = Math.atan2(p3.y - p2.y, p3.x - p2.x) - Math.atan2(p1.y - p2.y, p1.x - p2.x);
    let angle = Math.abs((radians * 180.0) / Math.PI);
    
    if (angle > 180.0) {
      angle = 360.0 - angle;
    }
    
    return Math.round(angle);
  }
}
