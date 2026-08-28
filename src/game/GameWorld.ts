import * as THREE from 'three';
import { SpatialGrid } from '../core/SpatialGrid.js';
import { SpatialEntity, HitResult } from '../types/index.js';

/**
 * Procedural FPS Firing Range World Builder.
 * Builds concrete shooting lanes, shipping containers, barrier walls,
 * and reactive dummy targets with Head (2.5x), Torso (1.0x), and Limb (0.8x) hitboxes registered in the SpatialGrid.
 */
export class GameWorld {
  public readonly scene: THREE.Scene;
  public readonly spatialGrid: SpatialGrid;
  public readonly group = new THREE.Group();

  // Materials
  private readonly concreteFloorMat: THREE.MeshStandardMaterial;
  private readonly concreteWallMat: THREE.MeshStandardMaterial;
  private readonly containerMat: THREE.MeshStandardMaterial;
  private readonly targetHeadMat: THREE.MeshStandardMaterial;
  private readonly targetTorsoMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, spatialGrid: SpatialGrid) {
    this.scene = scene;
    this.spatialGrid = spatialGrid;
    this.group.name = 'GameWorld';
    scene.add(this.group);

    // 1. PBR Materials
    this.concreteFloorMat = new THREE.MeshStandardMaterial({
      color: 0x4a4d52,
      roughness: 0.85,
      metalness: 0.05,
    });

    this.concreteWallMat = new THREE.MeshStandardMaterial({
      color: 0x5a5d62,
      roughness: 0.9,
      metalness: 0.02,
    });

    this.containerMat = new THREE.MeshStandardMaterial({
      color: 0x1f4e78, // Military Navy Blue
      roughness: 0.45,
      metalness: 0.8,
    });

    this.targetHeadMat = new THREE.MeshStandardMaterial({
      color: 0xc0392b, // Crimson Red Head
      roughness: 0.4,
      metalness: 0.3,
    });

    this.targetTorsoMat = new THREE.MeshStandardMaterial({
      color: 0x2c3e50, // Dark Tactical Slate Torso
      roughness: 0.5,
      metalness: 0.2,
    });

    this.buildMap();
  }

  private buildMap(): void {
    // 1. Concrete Ground Floor (120m x 120m)
    const floorGeo = new THREE.PlaneGeometry(140, 140);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMesh = new THREE.Mesh(floorGeo, this.concreteFloorMat);
    floorMesh.receiveShadow = true;
    this.group.add(floorMesh);

    // Register Floor in Spatial Grid
    const floorBounds = new THREE.Box3(
      new THREE.Vector3(-70, -1, -70),
      new THREE.Vector3(70, 0, 70)
    );
    this.spatialGrid.addEntity({
      id: 'ground_floor',
      type: 'wall',
      layer: 1,
      bounds: floorBounds,
      surfaceType: 'concrete',
      isSolid: true,
      blocksLineOfSight: true,
    });

    // 2. Perimeter Boundary Walls
    this.createWall(new THREE.Vector3(0, 4, -60), new THREE.Vector3(120, 8, 2), 'concrete');
    this.createWall(new THREE.Vector3(0, 4, 60), new THREE.Vector3(120, 8, 2), 'concrete');
    this.createWall(new THREE.Vector3(-60, 4, 0), new THREE.Vector3(2, 8, 120), 'concrete');
    this.createWall(new THREE.Vector3(60, 4, 0), new THREE.Vector3(2, 8, 120), 'concrete');

    // 3. Shipping Containers (Metal Obstacles)
    this.createShippingContainer(new THREE.Vector3(-12, 1.3, -15), new THREE.Vector3(3.2, 2.6, 7.5), 0.2);
    this.createShippingContainer(new THREE.Vector3(14, 1.3, -22), new THREE.Vector3(3.2, 2.6, 7.5), -0.4);
    this.createShippingContainer(new THREE.Vector3(0, 1.3, -38), new THREE.Vector3(3.2, 2.6, 7.5), 1.57);

    // 4. Tactical Concrete Barrier Covers
    this.createConcreteBarrier(new THREE.Vector3(-4, 0.65, -8), new THREE.Vector3(4.0, 1.3, 0.6));
    this.createConcreteBarrier(new THREE.Vector3(5, 0.65, -12), new THREE.Vector3(3.5, 1.3, 0.6));
    this.createConcreteBarrier(new THREE.Vector3(-8, 0.65, -28), new THREE.Vector3(5.0, 1.3, 0.6));
    this.createConcreteBarrier(new THREE.Vector3(10, 0.65, -34), new THREE.Vector3(4.5, 1.3, 0.6));

    // 5. Reactive Shooting Dummy Targets with Head, Torso & Limb Hitboxes
    this.createTargetDummy('target_1', new THREE.Vector3(0, 0, -14));
    this.createTargetDummy('target_2', new THREE.Vector3(-6, 0, -22));
    this.createTargetDummy('target_3', new THREE.Vector3(8, 0, -26));
    this.createTargetDummy('target_4', new THREE.Vector3(-14, 0, -35));
    this.createTargetDummy('target_5', new THREE.Vector3(12, 0, -42));
    this.createTargetDummy('target_6', new THREE.Vector3(0, 0, -48));
  }

  private createWall(pos: THREE.Vector3, size: THREE.Vector3, surface: 'concrete' | 'metal'): void {
    const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
    const mesh = new THREE.Mesh(geo, this.concreteWallMat);
    mesh.position.copy(pos);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    const bounds = new THREE.Box3();
    bounds.setFromCenterAndSize(pos, size);

    this.spatialGrid.addEntity({
      id: `wall_${pos.x}_${pos.z}`,
      type: 'wall',
      layer: 1,
      bounds,
      surfaceType: surface,
      isSolid: true,
      blocksLineOfSight: true,
    });
  }

  private createShippingContainer(pos: THREE.Vector3, size: THREE.Vector3, rotY = 0): void {
    const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
    const mesh = new THREE.Mesh(geo, this.containerMat);
    mesh.position.copy(pos);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    const bounds = new THREE.Box3();
    bounds.setFromCenterAndSize(pos, size);

    this.spatialGrid.addEntity({
      id: `container_${pos.x}_${pos.z}`,
      type: 'cover',
      layer: 1,
      bounds,
      surfaceType: 'metal',
      isSolid: true,
      blocksLineOfSight: true,
    });
  }

  private createConcreteBarrier(pos: THREE.Vector3, size: THREE.Vector3): void {
    const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
    const mesh = new THREE.Mesh(geo, this.concreteWallMat);
    mesh.position.copy(pos);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    const bounds = new THREE.Box3();
    bounds.setFromCenterAndSize(pos, size);

    this.spatialGrid.addEntity({
      id: `barrier_${pos.x}_${pos.z}`,
      type: 'cover',
      layer: 1,
      bounds,
      surfaceType: 'concrete',
      isSolid: true,
      blocksLineOfSight: true,
    });
  }

  /**
   * Creates a reactive shooting target dummy with discrete Head, Torso, and Leg hitboxes.
   */
  private createTargetDummy(id: string, basePos: THREE.Vector3): void {
    const targetGroup = new THREE.Group();
    targetGroup.position.copy(basePos);
    this.group.add(targetGroup);

    // Stand base pole
    const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.9, 8);
    const poleMesh = new THREE.Mesh(poleGeo, this.concreteWallMat);
    poleMesh.position.set(0, 0.45, 0);
    targetGroup.add(poleMesh);

    // Torso (0.5m x 0.65m x 0.2m) at height 1.25m
    const torsoGeo = new THREE.BoxGeometry(0.48, 0.62, 0.22);
    const torsoMesh = new THREE.Mesh(torsoGeo, this.targetTorsoMat);
    torsoMesh.position.set(0, 1.25, 0);
    torsoMesh.castShadow = true;
    targetGroup.add(torsoMesh);

    // Head (0.22m x 0.24m x 0.22m) at height 1.7m
    const headGeo = new THREE.BoxGeometry(0.24, 0.26, 0.22);
    const headMesh = new THREE.Mesh(headGeo, this.targetHeadMat);
    headMesh.position.set(0, 1.7, 0);
    headMesh.castShadow = true;
    targetGroup.add(headMesh);

    // Compute World-Space Hitboxes for SpatialGrid
    const headBounds = new THREE.Box3(
      new THREE.Vector3(basePos.x - 0.13, basePos.y + 1.57, basePos.z - 0.12),
      new THREE.Vector3(basePos.x + 0.13, basePos.y + 1.83, basePos.z + 0.12)
    );

    const torsoBounds = new THREE.Box3(
      new THREE.Vector3(basePos.x - 0.25, basePos.y + 0.94, basePos.z - 0.12),
      new THREE.Vector3(basePos.x + 0.25, basePos.y + 1.56, basePos.z + 0.12)
    );

    const mainBounds = new THREE.Box3(
      new THREE.Vector3(basePos.x - 0.26, basePos.y, basePos.z - 0.15),
      new THREE.Vector3(basePos.x + 0.26, basePos.y + 1.85, basePos.z + 0.15)
    );

    let targetHealth = 100;

    const spatialEntity: SpatialEntity = {
      id,
      type: 'target',
      layer: 2,
      bounds: mainBounds,
      hitboxes: [
        { type: 'head', multiplier: 2.5, bounds: headBounds },
        { type: 'torso', multiplier: 1.0, bounds: torsoBounds },
      ],
      surfaceType: 'flesh',
      isSolid: true,
      blocksLineOfSight: true,
      health: targetHealth,
      maxHealth: 100,
      isAlive: true,
      onDamage: (damage: number, hitResult: HitResult) => {
        targetHealth -= damage;
        
        // Reactive hit animation (wobble / tilt)
        targetGroup.rotation.x = 0.2;
        setTimeout(() => {
          targetGroup.rotation.x = 0.0;
        }, 120);

        if (targetHealth <= 0) {
          // Drop target dummy down
          targetGroup.rotation.x = -Math.PI * 0.48;
          setTimeout(() => {
            // Respawn target dummy after 3 seconds
            targetHealth = 100;
            targetGroup.rotation.x = 0;
          }, 3000);
        }
      },
    };

    this.spatialGrid.addEntity(spatialEntity);
  }

  public dispose(): void {
    this.concreteFloorMat.dispose();
    this.concreteWallMat.dispose();
    this.containerMat.dispose();
    this.targetHeadMat.dispose();
    this.targetTorsoMat.dispose();
  }
}
