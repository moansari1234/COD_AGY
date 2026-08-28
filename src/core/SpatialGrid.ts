import * as THREE from 'three';
import { SpatialEntity, HitResult, HitboxType, SurfaceType, EntityHitbox } from '../types/index.js';

export interface SpatialGridConfig {
  cellSize?: number; // Size of each cubic voxel cell in meters (default: 4.0m)
}

/**
 * AAA High Performance 3D Spatial Hash Grid for broadphase raycasting,
 * bullet collisions, hitbox resolution, explosion blast queries, and line-of-sight checks.
 * Uses 3D DDA (Digital Differential Analyzer) voxel traversal for ultra-fast raycasts with 0 allocations.
 */
export class SpatialGrid {
  public readonly cellSize: number;
  private readonly invCellSize: number;

  // Grid Cell Storage: Hash Key -> Entity Array
  private readonly cells = new Map<number, SpatialEntity[]>();
  
  // Entity Tracking: Entity ID -> List of Cell Keys
  private readonly entityCells = new Map<string, number[]>();
  private readonly entitiesById = new Map<string, SpatialEntity>();

  // Query Stamp to eliminate duplicate tests in multi-cell broadphase queries without Set allocations
  private currentQueryStamp = 1;
  private readonly entityQueryStamps = new Map<string, number>();

  // Pre-allocated scratch objects for zero-allocation math
  private readonly scratchRay = new THREE.Ray();
  private readonly scratchHitPoint = new THREE.Vector3();
  private readonly scratchNormal = new THREE.Vector3();
  private readonly scratchDiff = new THREE.Vector3();
  private readonly scratchDir = new THREE.Vector3();
  private readonly scratchBox = new THREE.Box3();
  private readonly defaultHitResult: HitResult;

  constructor(config: SpatialGridConfig = {}) {
    this.cellSize = config.cellSize ?? 4.0;
    this.invCellSize = 1.0 / this.cellSize;

    this.defaultHitResult = {
      hit: false,
      point: new THREE.Vector3(),
      normal: new THREE.Vector3(0, 1, 0),
      distance: Infinity,
      hitbox: 'torso',
      surface: 'concrete',
      entityId: null,
      damage: 0,
      isHeadshot: false,
      penetrated: false,
    };
  }

  /**
   * Fast integer 3D spatial hash using large prime multipliers.
   */
  private getHash(cx: number, cy: number, cz: number): number {
    // Prime numbers for spatial hashing
    const h1 = 0x8da6b343; // 2376523075
    const h2 = 0xd8163841; // 3625297985
    const h3 = 0xcb1ab31f; // 3407524639
    let n = (cx * h1) ^ (cy * h2) ^ (cz * h3);
    n = ((n >> 16) ^ n) * 0x45d9f3b;
    n = ((n >> 16) ^ n) * 0x45d9f3b;
    n = (n >> 16) ^ n;
    return n | 0;
  }

  /**
   * Add an entity to the spatial grid based on its AABB.
   */
  public addEntity(entity: SpatialEntity): void {
    if (this.entitiesById.has(entity.id)) {
      this.updateEntity(entity);
      return;
    }

    this.entitiesById.set(entity.id, entity);
    const cellKeys: number[] = [];

    const minX = Math.floor(entity.bounds.min.x * this.invCellSize);
    const maxX = Math.floor(entity.bounds.max.x * this.invCellSize);
    const minY = Math.floor(entity.bounds.min.y * this.invCellSize);
    const maxY = Math.floor(entity.bounds.max.y * this.invCellSize);
    const minZ = Math.floor(entity.bounds.min.z * this.invCellSize);
    const maxZ = Math.floor(entity.bounds.max.z * this.invCellSize);

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          const key = this.getHash(x, y, z);
          let cell = this.cells.get(key);
          if (!cell) {
            cell = [];
            this.cells.set(key, cell);
          }
          cell.push(entity);
          cellKeys.push(key);
        }
      }
    }

    this.entityCells.set(entity.id, cellKeys);
  }

  /**
   * Remove an entity from all registered grid cells.
   */
  public removeEntity(entityId: string): void {
    const entity = this.entitiesById.get(entityId);
    if (!entity) return;

    const cellKeys = this.entityCells.get(entityId);
    if (cellKeys) {
      for (let i = 0; i < cellKeys.length; i++) {
        const key = cellKeys[i];
        const cell = this.cells.get(key);
        if (cell) {
          const idx = cell.indexOf(entity);
          if (idx !== -1) {
            cell.splice(idx, 1);
          }
          if (cell.length === 0) {
            this.cells.delete(key);
          }
        }
      }
      this.entityCells.delete(entityId);
    }

    this.entitiesById.delete(entityId);
    this.entityQueryStamps.delete(entityId);
  }

  /**
   * Update an entity's position and bounding box in the grid.
   */
  public updateEntity(entity: SpatialEntity): void {
    this.removeEntity(entity.id);
    this.addEntity(entity);
  }

  /**
   * High performance 3D DDA Raycast Traversal with hitbox discrimination.
   * Traverses voxel grid cells along the ray and tests candidates.
   */
  public raycast(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance = 1000,
    filter?: (entity: SpatialEntity) => boolean,
    outResult: HitResult = this.defaultHitResult
  ): HitResult | null {
    // Increment query stamp to prevent redundant entity tests
    this.currentQueryStamp++;
    const queryStamp = this.currentQueryStamp;

    outResult.hit = false;
    outResult.distance = maxDistance;
    outResult.entityId = null;
    outResult.entity = undefined;

    this.scratchRay.origin.copy(origin);
    this.scratchRay.direction.copy(direction).normalize();

    // 3D DDA Initialization
    let currentX = Math.floor(origin.x * this.invCellSize);
    let currentY = Math.floor(origin.y * this.invCellSize);
    let currentZ = Math.floor(origin.z * this.invCellSize);

    const stepX = direction.x >= 0 ? 1 : -1;
    const stepY = direction.y >= 0 ? 1 : -1;
    const stepZ = direction.z >= 0 ? 1 : -1;

    const deltaX = direction.x !== 0 ? Math.abs(this.cellSize / direction.x) : Infinity;
    const deltaY = direction.y !== 0 ? Math.abs(this.cellSize / direction.y) : Infinity;
    const deltaZ = direction.z !== 0 ? Math.abs(this.cellSize / direction.z) : Infinity;

    // Distance to first cell boundary
    let nextVoxelX = (currentX + (stepX > 0 ? 1 : 0)) * this.cellSize;
    let nextVoxelY = (currentY + (stepY > 0 ? 1 : 0)) * this.cellSize;
    let nextVoxelZ = (currentZ + (stepZ > 0 ? 1 : 0)) * this.cellSize;

    let tMaxX = direction.x !== 0 ? (nextVoxelX - origin.x) / direction.x : Infinity;
    let tMaxY = direction.y !== 0 ? (nextVoxelY - origin.y) / direction.y : Infinity;
    let tMaxZ = direction.z !== 0 ? (nextVoxelZ - origin.z) / direction.z : Infinity;

    let traveledDistance = 0;
    let closestDist = maxDistance;
    let hitEntity: SpatialEntity | null = null;
    let hitHitbox: HitboxType = 'torso';
    let isHeadshot = false;

    // Safety iteration limit for DDA
    const maxSteps = Math.ceil(maxDistance * this.invCellSize) * 3 + 16;

    for (let step = 0; step < maxSteps && traveledDistance < closestDist; step++) {
      const key = this.getHash(currentX, currentY, currentZ);
      const cell = this.cells.get(key);

      if (cell && cell.length > 0) {
        for (let i = 0; i < cell.length; i++) {
          const entity = cell[i];

          // Skip if already tested in this raycast
          if (this.entityQueryStamps.get(entity.id) === queryStamp) {
            continue;
          }
          this.entityQueryStamps.set(entity.id, queryStamp);

          // Apply user filter (e.g. ignore shooter)
          if (filter && !filter(entity)) {
            continue;
          }

          // 1. Broadphase check against entity main bounding box
          if (!this.scratchRay.intersectsBox(entity.bounds)) {
            continue;
          }

          // 2. Narrowphase check: Sub-hitboxes (Head, Torso, Limbs) or main box
          if (entity.hitboxes && entity.hitboxes.length > 0) {
            for (let h = 0; h < entity.hitboxes.length; h++) {
              const hb = entity.hitboxes[h];
              const hitPt = this.scratchRay.intersectBox(hb.bounds, this.scratchHitPoint);
              if (hitPt) {
                const dist = origin.distanceTo(hitPt);
                if (dist < closestDist) {
                  closestDist = dist;
                  hitEntity = entity;
                  hitHitbox = hb.type;
                  isHeadshot = hb.type === 'head';
                  outResult.point.copy(hitPt);
                  this.calculateBoxNormal(hb.bounds, hitPt, outResult.normal);
                }
              }
            }
          } else {
            // Test main bounding box
            const hitPt = this.scratchRay.intersectBox(entity.bounds, this.scratchHitPoint);
            if (hitPt) {
              const dist = origin.distanceTo(hitPt);
              if (dist < closestDist) {
                closestDist = dist;
                hitEntity = entity;
                hitHitbox = 'torso';
                isHeadshot = false;
                outResult.point.copy(hitPt);
                this.calculateBoxNormal(entity.bounds, hitPt, outResult.normal);
              }
            }
          }
        }
      }

      // Step DDA to next voxel
      if (tMaxX < tMaxY) {
        if (tMaxX < tMaxZ) {
          traveledDistance = tMaxX;
          tMaxX += deltaX;
          currentX += stepX;
        } else {
          traveledDistance = tMaxZ;
          tMaxZ += deltaZ;
          currentZ += stepZ;
        }
      } else {
        if (tMaxY < tMaxZ) {
          traveledDistance = tMaxY;
          tMaxY += deltaY;
          currentY += stepY;
        } else {
          traveledDistance = tMaxZ;
          tMaxZ += deltaZ;
          currentZ += stepZ;
        }
      }
    }

    if (hitEntity) {
      outResult.hit = true;
      outResult.distance = closestDist;
      outResult.entityId = hitEntity.id;
      outResult.entity = hitEntity;
      outResult.hitbox = hitHitbox;
      outResult.surface = hitEntity.surfaceType;
      outResult.isHeadshot = isHeadshot;
      return outResult;
    }

    return null;
  }

  /**
   * Fast AABB surface normal calculation at intersection point.
   */
  private calculateBoxNormal(box: THREE.Box3, hitPoint: THREE.Vector3, outNormal: THREE.Vector3): THREE.Vector3 {
    const eps = 0.001;
    if (Math.abs(hitPoint.x - box.max.x) < eps) return outNormal.set(1, 0, 0);
    if (Math.abs(hitPoint.x - box.min.x) < eps) return outNormal.set(-1, 0, 0);
    if (Math.abs(hitPoint.y - box.max.y) < eps) return outNormal.set(0, 1, 0);
    if (Math.abs(hitPoint.y - box.min.y) < eps) return outNormal.set(0, -1, 0);
    if (Math.abs(hitPoint.z - box.max.z) < eps) return outNormal.set(0, 0, 1);
    if (Math.abs(hitPoint.z - box.min.z) < eps) return outNormal.set(0, 0, -1);
    return outNormal.set(0, 1, 0);
  }

  /**
   * Broadphase Sphere Query for Explosion Blast Radius and Proximity checks.
   * Populates outResults array with zero heap allocations.
   */
  public querySphere(
    center: THREE.Vector3,
    radius: number,
    outResults: SpatialEntity[] = [],
    filter?: (entity: SpatialEntity) => boolean
  ): SpatialEntity[] {
    this.currentQueryStamp++;
    const queryStamp = this.currentQueryStamp;
    outResults.length = 0;

    const minX = Math.floor((center.x - radius) * this.invCellSize);
    const maxX = Math.floor((center.x + radius) * this.invCellSize);
    const minY = Math.floor((center.y - radius) * this.invCellSize);
    const maxY = Math.floor((center.y + radius) * this.invCellSize);
    const minZ = Math.floor((center.z - radius) * this.invCellSize);
    const maxZ = Math.floor((center.z + radius) * this.invCellSize);

    const radiusSq = radius * radius;

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          const key = this.getHash(x, y, z);
          const cell = this.cells.get(key);
          if (!cell) continue;

          for (let i = 0; i < cell.length; i++) {
            const entity = cell[i];

            if (this.entityQueryStamps.get(entity.id) === queryStamp) {
              continue;
            }
            this.entityQueryStamps.set(entity.id, queryStamp);

            if (filter && !filter(entity)) {
              continue;
            }

            // Test if entity AABB intersects sphere
            const distSq = entity.bounds.distanceToPoint(center);
            if (distSq <= radius) {
              outResults.push(entity);
            }
          }
        }
      }
    }

    return outResults;
  }

  /**
   * Fast Line of Sight Raycast check between two points.
   * Returns true if there is an unobstructed path, or false if solid geometry blocks line of sight.
   */
  public hasLineOfSight(
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    obstacleFilter?: (entity: SpatialEntity) => boolean
  ): boolean {
    this.scratchDiff.subVectors(p2, p1);
    const totalDist = this.scratchDiff.length();
    if (totalDist < 0.001) return true;

    this.scratchDir.copy(this.scratchDiff).multiplyScalar(1.0 / totalDist);

    const hit = this.raycast(
      p1,
      this.scratchDir,
      totalDist,
      (entity) => {
        if (!entity.blocksLineOfSight || !entity.isSolid) return false;
        if (obstacleFilter && !obstacleFilter(entity)) return false;
        return true;
      },
      this.defaultHitResult
    );

    return !hit || !hit.hit;
  }

  /**
   * Clear all entities and grid cells.
   */
  public clear(): void {
    this.cells.clear();
    this.entityCells.clear();
    this.entitiesById.clear();
    this.entityQueryStamps.clear();
  }
}
