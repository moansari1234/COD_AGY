import * as THREE from 'three';
import { MaterialKit } from './MaterialKit';

/**
 * Multi-Level Call of Duty Killhouse / Tactical Compound Map.
 * Features central courtyard with stacked ISO shipping containers, 2-story warehouse
 * with industrial catwalks & breachable doors, perimeter guard towers, concrete Jersey barriers,
 * sandbag bunkers, explosive fuel barrels, and clutter.
 */
export class TacticalCompound {
  public group: THREE.Group;
  public colliders: THREE.Box3[] = [];
  public explosiveBarrels: { mesh: THREE.Mesh; position: THREE.Vector3; health: number; exploded: boolean }[] = [];
  public skylightPositions: THREE.Vector3[] = [];
  public indoorLightPositions: THREE.Vector3[] = [];

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'TacticalCompound';

    const matKit = MaterialKit.getInstance();

    this.buildGround(matKit);
    this.buildWarehouse(matKit);
    this.buildShippingContainers(matKit);
    this.buildPerimeterFenceAndTowers(matKit);
    this.buildBarriersAndBunkers(matKit);
    this.buildExplosiveBarrels(matKit);
    this.buildIndustrialClutter(matKit);
  }

  /**
   * 1. Ground Surface & Compound Perimeter Foundation
   */
  private buildGround(matKit: MaterialKit) {
    const groundGeom = new THREE.PlaneGeometry(100, 100, 16, 16);
    const groundMesh = new THREE.Mesh(groundGeom, matKit.get('concreteFloor'));
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.receiveShadow = true;
    this.group.add(groundMesh);

    // Compound Foundation Curb Border
    const curbGeom = new THREE.BoxGeometry(102, 0.4, 1.0);
    const curbMat = matKit.get('concreteWall');

    const curbN = new THREE.Mesh(curbGeom, curbMat);
    curbN.position.set(0, 0.2, -50.5);
    this.group.add(curbN);
    this.addBoxCollider(curbN);

    const curbS = new THREE.Mesh(curbGeom, curbMat);
    curbS.position.set(0, 0.2, 50.5);
    this.group.add(curbS);
    this.addBoxCollider(curbS);

    const curbE = new THREE.Mesh(curbGeom, curbMat);
    curbE.rotation.y = Math.PI / 2;
    curbE.position.set(50.5, 0.2, 0);
    this.group.add(curbE);
    this.addBoxCollider(curbE);

    const curbW = new THREE.Mesh(curbGeom, curbMat);
    curbW.rotation.y = Math.PI / 2;
    curbW.position.set(-50.5, 0.2, 0);
    this.group.add(curbW);
    this.addBoxCollider(curbW);
  }

  /**
   * 2. Two-Story Warehouse Building (Catwalks, Skylights, Sniper Windows)
   */
  private buildWarehouse(matKit: MaterialKit) {
    const warehouseGroup = new THREE.Group();
    warehouseGroup.position.set(-18, 0, -20);

    const wallMat = matKit.get('concreteWall');
    const metalWallMat = matKit.get('shippingContainerBlue');
    const trimMat = matKit.get('gunmetalDark');

    const width = 28;
    const depth = 36;
    const height = 9;

    // Concrete Lower Foundation Walls (height 3.5m)
    const lowerWallN = new THREE.Mesh(new THREE.BoxGeometry(width, 3.5, 0.5), wallMat);
    lowerWallN.position.set(0, 1.75, -depth / 2);
    warehouseGroup.add(lowerWallN);
    this.addBoxCollider(lowerWallN, warehouseGroup.position);

    const lowerWallS1 = new THREE.Mesh(new THREE.BoxGeometry(10, 3.5, 0.5), wallMat);
    lowerWallS1.position.set(-9, 1.75, depth / 2);
    warehouseGroup.add(lowerWallS1);
    this.addBoxCollider(lowerWallS1, warehouseGroup.position);

    const lowerWallS2 = new THREE.Mesh(new THREE.BoxGeometry(10, 3.5, 0.5), wallMat);
    lowerWallS2.position.set(9, 1.75, depth / 2);
    warehouseGroup.add(lowerWallS2);
    this.addBoxCollider(lowerWallS2, warehouseGroup.position);

    // Roll-up Open Hangar Doorway in South Wall (width 8m, height 3.5m)
    const doorFrameGeom = new THREE.BoxGeometry(8.2, 0.4, 0.6);
    const doorFrame = new THREE.Mesh(doorFrameGeom, matKit.get('hazardStripe'));
    doorFrame.position.set(0, 3.5, depth / 2);
    warehouseGroup.add(doorFrame);

    const lowerWallE = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.5, depth), wallMat);
    lowerWallE.position.set(width / 2, 1.75, 0);
    warehouseGroup.add(lowerWallE);
    this.addBoxCollider(lowerWallE, warehouseGroup.position);

    const lowerWallW = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.5, depth), wallMat);
    lowerWallW.position.set(-width / 2, 1.75, 0);
    warehouseGroup.add(lowerWallW);
    this.addBoxCollider(lowerWallW, warehouseGroup.position);

    // Corrugated Metal Upper Walls (height 5.5m)
    const upperWallN = new THREE.Mesh(new THREE.BoxGeometry(width, 5.5, 0.4), metalWallMat);
    upperWallN.position.set(0, 6.25, -depth / 2);
    warehouseGroup.add(upperWallN);
    this.addBoxCollider(upperWallN, warehouseGroup.position);

    const upperWallS = new THREE.Mesh(new THREE.BoxGeometry(width, 5.5, 0.4), metalWallMat);
    upperWallS.position.set(0, 6.25, depth / 2);
    warehouseGroup.add(upperWallS);
    this.addBoxCollider(upperWallS, warehouseGroup.position);

    // Sniper Vantage Windows in South Upper Wall
    const sniperWindowGeom = new THREE.BoxGeometry(3.5, 1.6, 0.6);
    const windowFrameMat = matKit.get('gunmetalTrim');

    const winLeft = new THREE.Mesh(sniperWindowGeom, windowFrameMat);
    winLeft.position.set(-7, 6.0, depth / 2);
    warehouseGroup.add(winLeft);

    const winRight = new THREE.Mesh(sniperWindowGeom, windowFrameMat);
    winRight.position.set(7, 6.0, depth / 2);
    warehouseGroup.add(winRight);

    const upperWallE = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.5, depth), metalWallMat);
    upperWallE.position.set(width / 2, 6.25, 0);
    warehouseGroup.add(upperWallE);
    this.addBoxCollider(upperWallE, warehouseGroup.position);

    const upperWallW = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.5, depth), metalWallMat);
    upperWallW.position.set(-width / 2, 6.25, 0);
    warehouseGroup.add(upperWallW);
    this.addBoxCollider(upperWallW, warehouseGroup.position);

    // Roof Truss & Corrugated Roof with Skylights
    const roofGeom = new THREE.BoxGeometry(width + 1.5, 0.4, depth + 1.5);
    const roof = new THREE.Mesh(roofGeom, matKit.get('shippingContainerBlue'));
    roof.position.set(0, height + 0.2, 0);
    warehouseGroup.add(roof);
    this.addBoxCollider(roof, warehouseGroup.position);

    // 4 Skylights opening in the roof for God Rays
    const skylightPositionsLocal = [
      new THREE.Vector3(-6, height + 0.2, -8),
      new THREE.Vector3(6, height + 0.2, -8),
      new THREE.Vector3(-6, height + 0.2, 8),
      new THREE.Vector3(6, height + 0.2, 8)
    ];

    skylightPositionsLocal.forEach(pos => {
      const skylightGlass = new THREE.Mesh(
        new THREE.BoxGeometry(4.0, 0.1, 6.0),
        matKit.get('holoGlass')
      );
      skylightGlass.position.copy(pos);
      warehouseGroup.add(skylightGlass);

      const worldPos = pos.clone().add(warehouseGroup.position);
      this.skylightPositions.push(worldPos);
    });

    // Interior Steel Catwalks (at height 4.2m)
    const catwalkMat = matKit.get('gunmetalDark');
    const catwalkN = new THREE.Mesh(new THREE.BoxGeometry(width - 4, 0.15, 2.5), catwalkMat);
    catwalkN.position.set(0, 4.2, -depth / 2 + 3);
    warehouseGroup.add(catwalkN);
    this.addBoxCollider(catwalkN, warehouseGroup.position);

    const catwalkS = new THREE.Mesh(new THREE.BoxGeometry(width - 4, 0.15, 2.5), catwalkMat);
    catwalkS.position.set(0, 4.2, depth / 2 - 3);
    warehouseGroup.add(catwalkS);
    this.addBoxCollider(catwalkS, warehouseGroup.position);

    const catwalkBridge = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.15, depth - 6), catwalkMat);
    catwalkBridge.position.set(-width / 2 + 3, 4.2, 0);
    warehouseGroup.add(catwalkBridge);
    this.addBoxCollider(catwalkBridge, warehouseGroup.position);

    // Catwalk Safety Handrails
    const railGeom = new THREE.BoxGeometry(width - 4, 1.0, 0.08);
    const railN = new THREE.Mesh(railGeom, trimMat);
    railN.position.set(0, 4.8, -depth / 2 + 4.2);
    warehouseGroup.add(railN);

    // Access Staircase to Catwalk
    const stairGroup = new THREE.Group();
    const steps = 14;
    const stepHeight = 4.2 / steps;
    const stepDepth = 0.35;
    for (let i = 0; i < steps; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.0, stepHeight, stepDepth), catwalkMat);
      step.position.set(0, (i + 0.5) * stepHeight, -i * stepDepth);
      stairGroup.add(step);
    }
    stairGroup.position.set(-width / 2 + 3, 0, depth / 2 - 4.5);
    stairGroup.rotation.y = Math.PI;
    warehouseGroup.add(stairGroup);

    // Fluorescent Light Fixtures suspended inside
    const flLightGeom = new THREE.BoxGeometry(3.0, 0.1, 0.3);
    const flMat = matKit.get('fluorescentLight');
    const indoorLights = [
      new THREE.Vector3(0, 8.0, -10),
      new THREE.Vector3(0, 8.0, 0),
      new THREE.Vector3(0, 8.0, 10),
      new THREE.Vector3(-8, 8.0, 0),
      new THREE.Vector3(8, 8.0, 0)
    ];

    indoorLights.forEach(pos => {
      const flFixture = new THREE.Mesh(flLightGeom, flMat);
      flFixture.position.copy(pos);
      warehouseGroup.add(flFixture);

      const wPos = pos.clone().add(warehouseGroup.position);
      this.indoorLightPositions.push(wPos);
    });

    this.group.add(warehouseGroup);
  }

  /**
   * 3. Stacked Shipping Containers Forming Tactical Courtyard Lanes
   */
  private buildShippingContainers(matKit: MaterialKit) {
    const containerGeom20 = new THREE.BoxGeometry(2.44, 2.59, 6.06);
    const containerGeom40 = new THREE.BoxGeometry(2.44, 2.59, 12.19);

    const materials = [
      matKit.get('shippingContainerRed'),
      matKit.get('shippingContainerBlue'),
      matKit.get('shippingContainerOlive'),
      matKit.get('shippingContainerTan')
    ];

    const containerLayouts = [
      // Central Courtyard chokepoint containers
      { pos: [12, 1.3, -4], rot: 0.1, geom: containerGeom40, mat: 0 },
      { pos: [12, 3.89, -4], rot: 0.1, geom: containerGeom40, mat: 1 }, // Stacked 2nd level
      { pos: [4, 1.3, 14], rot: Math.PI / 2, geom: containerGeom40, mat: 2 },
      { pos: [-8, 1.3, 16], rot: 0.35, geom: containerGeom20, mat: 3 },
      { pos: [22, 1.3, 12], rot: -0.2, geom: containerGeom20, mat: 0 },
      { pos: [22, 3.89, 12], rot: -0.2, geom: containerGeom20, mat: 3 }, // Stacked
      { pos: [18, 1.3, -22], rot: Math.PI / 3, geom: containerGeom40, mat: 1 },
      { pos: [-2, 1.3, -6], rot: -0.15, geom: containerGeom20, mat: 2 },
      { pos: [28, 1.3, -8], rot: Math.PI / 2, geom: containerGeom40, mat: 0 },
      { pos: [-28, 1.3, 18], rot: 0, geom: containerGeom40, mat: 1 },
      { pos: [-22, 1.3, 28], rot: Math.PI / 4, geom: containerGeom20, mat: 2 },
      { pos: [6, 1.3, -28], rot: 0.5, geom: containerGeom20, mat: 3 }
    ];

    containerLayouts.forEach(c => {
      const mesh = new THREE.Mesh(c.geom, materials[c.mat]);
      mesh.position.set(c.pos[0], c.pos[1], c.pos[2]);
      mesh.rotation.y = c.rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.addBoxCollider(mesh);
    });
  }

  /**
   * 4. 4 Perimeter Sniper Guard Towers & Chain-link Fence
   */
  private buildPerimeterFenceAndTowers(matKit: MaterialKit) {
    const towerPositions = [
      new THREE.Vector3(-42, 0, -42),
      new THREE.Vector3(42, 0, -42),
      new THREE.Vector3(-42, 0, 42),
      new THREE.Vector3(42, 0, 42)
    ];

    const metalMat = matKit.get('gunmetalDark');
    const woodMat = matKit.get('woodCrate');
    const sandbagMat = matKit.get('sandbag');

    towerPositions.forEach(pos => {
      const tower = new THREE.Group();
      tower.position.copy(pos);

      // 4 Steel Support Legs
      const legGeom = new THREE.CylinderGeometry(0.12, 0.12, 7.0, 8);
      const legOffsets = [
        [-2.0, 3.5, -2.0],
        [2.0, 3.5, -2.0],
        [-2.0, 3.5, 2.0],
        [2.0, 3.5, 2.0]
      ];

      legOffsets.forEach(off => {
        const leg = new THREE.Mesh(legGeom, metalMat);
        leg.position.set(off[0], off[1], off[2]);
        tower.add(leg);
      });

      // Wooden Guard Platform (at 7m height)
      const platformGeom = new THREE.BoxGeometry(4.8, 0.25, 4.8);
      const platform = new THREE.Mesh(platformGeom, woodMat);
      platform.position.set(0, 7.0, 0);
      tower.add(platform);
      this.addBoxCollider(platform, pos);

      // Sandbag Parapet Wall around platform
      const sandbagParapet = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.9, 0.4), sandbagMat);
      sandbagParapet.position.set(0, 7.55, 2.2);
      tower.add(sandbagParapet);
      this.addBoxCollider(sandbagParapet, pos);

      const sandbagParapetN = sandbagParapet.clone();
      sandbagParapetN.position.set(0, 7.55, -2.2);
      tower.add(sandbagParapetN);
      this.addBoxCollider(sandbagParapetN, pos);

      // Roof Canopy
      const roofCanopy = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.15, 5.2), matKit.get('shippingContainerOlive'));
      roofCanopy.position.set(0, 9.5, 0);
      tower.add(roofCanopy);

      // Access Ladder
      const ladderRungGeom = new THREE.CylinderGeometry(0.02, 0.02, 0.7, 6);
      ladderRungGeom.rotateZ(Math.PI / 2);
      for (let y = 0.5; y < 7.0; y += 0.4) {
        const rung = new THREE.Mesh(ladderRungGeom, metalMat);
        rung.position.set(2.0, y, 0);
        tower.add(rung);
      }

      this.group.add(tower);
    });
  }

  /**
   * 5. Concrete Jersey Barriers & Sandbag Bunkers
   */
  private buildBarriersAndBunkers(matKit: MaterialKit) {
    const barrierGeom = new THREE.BoxGeometry(3.0, 0.9, 0.6);
    const barrierMat = matKit.get('concreteWall');
    const hazardMat = matKit.get('hazardStripe');

    const barrierLocations = [
      { pos: [0, 0.45, 8], rot: 0 },
      { pos: [3.2, 0.45, 8.2], rot: 0.1 },
      { pos: [-3.2, 0.45, 8.2], rot: -0.1 },
      { pos: [14, 0.45, 24], rot: Math.PI / 4 },
      { pos: [-16, 0.45, -4], rot: -Math.PI / 6 },
      { pos: [28, 0.45, -2], rot: Math.PI / 2 },
      { pos: [-24, 0.45, 6], rot: 0 }
    ];

    barrierLocations.forEach(b => {
      const mesh = new THREE.Mesh(barrierGeom, barrierMat);
      mesh.position.set(b.pos[0], b.pos[1], b.pos[2]);
      mesh.rotation.y = b.rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.addBoxCollider(mesh);

      // Reflective hazard stripe marker on barrier center
      const marker = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 0.62), hazardMat);
      marker.position.set(b.pos[0], b.pos[1] + 0.15, b.pos[2]);
      marker.rotation.y = b.rot;
      this.group.add(marker);
    });

    // Fortified Sandbag Bunkers
    const sandbagGeom = new THREE.BoxGeometry(0.8, 0.3, 0.45);
    const sandbagMat = matKit.get('sandbag');

    const bunkerPositions = [
      new THREE.Vector3(8, 0, -12),
      new THREE.Vector3(-14, 0, 10),
      new THREE.Vector3(30, 0, 18)
    ];

    bunkerPositions.forEach(bPos => {
      const bunker = new THREE.Group();
      bunker.position.copy(bPos);

      // Stacked curved sandbags
      for (let layer = 0; layer < 4; layer++) {
        for (let a = -4; a <= 4; a++) {
          const angle = a * 0.22;
          const radius = 2.4;
          const bag = new THREE.Mesh(sandbagGeom, sandbagMat);
          bag.position.set(Math.sin(angle) * radius, layer * 0.28 + 0.15, Math.cos(angle) * radius);
          bag.rotation.y = angle;
          bunker.add(bag);
        }
      }

      this.group.add(bunker);
      this.addBoxCollider(bunker, bPos);
    });
  }

  /**
   * 6. Explosive Red Fuel Barrels (Can be detonated by bullets/explosions)
   */
  private buildExplosiveBarrels(matKit: MaterialKit) {
    const barrelGeom = new THREE.CylinderGeometry(0.32, 0.32, 0.95, 16);
    const barrelMat = matKit.get('redBarrel');

    const barrelPositions = [
      new THREE.Vector3(10.5, 0.48, -1.2),
      new THREE.Vector3(11.2, 0.48, -1.5),
      new THREE.Vector3(-6.5, 0.48, 14.5),
      new THREE.Vector3(20.5, 0.48, 14.2),
      new THREE.Vector3(24.5, 0.48, -6.5),
      new THREE.Vector3(-14.2, 0.48, -12.5),
      new THREE.Vector3(2.5, 0.48, 26.5)
    ];

    barrelPositions.forEach(pos => {
      const barrel = new THREE.Mesh(barrelGeom, barrelMat);
      barrel.position.copy(pos);
      barrel.castShadow = true;
      this.group.add(barrel);
      this.addBoxCollider(barrel);

      this.explosiveBarrels.push({
        mesh: barrel,
        position: pos.clone(),
        health: 25,
        exploded: false
      });
    });
  }

  /**
   * 7. Industrial Clutter (Wooden Supply Crates, Forklift Pallets, Tire Stacks)
   */
  private buildIndustrialClutter(matKit: MaterialKit) {
    const crateGeom = new THREE.BoxGeometry(1.2, 1.2, 1.2);
    const crateMat = matKit.get('woodCrate');

    const cratePositions = [
      { pos: [14, 0.6, -14], rot: 0.2 },
      { pos: [14, 1.8, -14], rot: 0.35 }, // Stacked crate
      { pos: [15.3, 0.6, -14], rot: -0.1 },
      { pos: [-12, 0.6, 22], rot: 0.5 },
      { pos: [26, 0.6, 6], rot: -0.4 },
      { pos: [-4, 0.6, -16], rot: 0.15 }
    ];

    cratePositions.forEach(c => {
      const crate = new THREE.Mesh(crateGeom, crateMat);
      crate.position.set(c.pos[0], c.pos[1], c.pos[2]);
      crate.rotation.y = c.rot;
      crate.castShadow = true;
      this.group.add(crate);
      this.addBoxCollider(crate);
    });

    // Forklift Pallets
    const palletGeom = new THREE.BoxGeometry(1.3, 0.15, 1.1);
    const palletPositions = [
      [13.5, 0.08, -11],
      [13.5, 0.23, -11],
      [-10, 0.08, 18],
      [20, 0.08, -18]
    ];

    palletPositions.forEach(p => {
      const pallet = new THREE.Mesh(palletGeom, crateMat);
      pallet.position.set(p[0], p[1], p[2]);
      this.group.add(pallet);
    });
  }

  private addBoxCollider(object: THREE.Object3D, parentOffset?: THREE.Vector3) {
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    if (parentOffset) {
      box.min.add(parentOffset);
      box.max.add(parentOffset);
    }
    this.colliders.push(box);
  }

  /**
   * Fast Sphere-AABB Collision Resolution for Player / Camera.
   */
  public checkPlayerCollision(position: THREE.Vector3, radius = 0.45): THREE.Vector3 {
    const correctedPos = position.clone();

    for (let i = 0; i < this.colliders.length; i++) {
      const box = this.colliders[i];

      // Find closest point on AABB to sphere center
      const closestX = Math.max(box.min.x, Math.min(correctedPos.x, box.max.x));
      const closestY = Math.max(box.min.y, Math.min(correctedPos.y, box.max.y));
      const closestZ = Math.max(box.min.z, Math.min(correctedPos.z, box.max.z));

      const distX = correctedPos.x - closestX;
      const distY = correctedPos.y - closestY;
      const distZ = correctedPos.z - closestZ;

      const distSq = distX * distX + distY * distY + distZ * distZ;

      if (distSq < radius * radius && distSq > 0.000001) {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist;
        const pushX = (distX / dist) * overlap;
        const pushZ = (distZ / dist) * overlap;

        // Push horizontally
        correctedPos.x += pushX;
        correctedPos.z += pushZ;
      }
    }

    return correctedPos;
  }
}
