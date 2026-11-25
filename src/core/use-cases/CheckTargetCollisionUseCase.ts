import type { Target } from '../domain/Target';

export class CheckTargetCollisionUseCase {
  /**
   * Checks if a point (normalized 0-1) is inside a target.
   */
  execute(handPosition: { x: number, y: number }, target: Target): boolean {
    if (!target.active) return false;
    
    // Note: This calculates collision in normalized coordinates
    // Adjust aspect ratio if canvas width/height are very different
    const dx = handPosition.x - target.x;
    const dy = handPosition.y - target.y;
    
    const distance = Math.sqrt(dx * dx + dy * dy);
    
    return distance < target.radius;
  }
}
