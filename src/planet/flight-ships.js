/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { createTravelShip, loadTravelShipAsset } from "./ship-model";

export function createFlightShips(scene) {
  const group = new THREE.Group(), ships = [], direction = new THREE.Vector3(),
    origin = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), basis = new THREE.Matrix4();
  group.name = "parchar-flight-ships";
  scene.add(group);
  let template = null, loading = false, disposed = false, count = 0;

  function prepare() {
    if (loading || template || disposed) return;
    loading = true;
    loadTravelShipAsset().then((asset) => {
      if (disposed) return;
      template = createTravelShip(asset);
      template.userData.setEnginePower(1);
      const centralPlume = template.getObjectByName("spacecraft-comet-exhaust");
      if (centralPlume) centralPlume.visible = false;
    }).catch(() => {}).finally(() => { loading = false; });
  }

  return {
    begin() {
      count = 0;
      ships.forEach((ship) => { ship.visible = false; });
    },
    place(slot, position, previous) {
      if (disposed || slot >= 5) return false;
      if (!template) { prepare(); return false; }
      direction.copy(position).sub(previous);
      if (direction.lengthSq() < 1e-10) return false;
      direction.normalize();
      let ship = ships[slot];
      if (!ship) {
        ship = template.clone(true);
        ships[slot] = ship;
        group.add(ship);
      }
      basis.lookAt(direction, origin, up);
      ship.quaternion.setFromRotationMatrix(basis);
      ship.position.copy(position);
      ship.visible = true;
      count++;
      return true;
    },
    get count() { return count; },
    dispose() {
      disposed = true;
      scene.remove(group);
      // Shared model resources are disposed by the scene's normal cleanup.
    },
  };
}
