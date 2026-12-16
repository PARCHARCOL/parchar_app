/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinnedModel } from "three/addons/utils/SkeletonUtils.js";
import { createShepherdMotion } from "./shepherd-motion.js";

let shepherdAssetPromise;

export function loadGermanShepherdAsset() {
  if (!shepherdAssetPromise) {
    shepherdAssetPromise = new GLTFLoader()
      .loadAsync("/models/parchar-german-shepherd.glb?v=2")
      .catch((error) => {
        shepherdAssetPromise = null;
        throw error;
      });
  }
  return shepherdAssetPromise;
}

export function installGermanShepherd(companion, asset) {
  if (!companion?.setDogModel || !asset?.scene) return false;

  const model = cloneSkinnedModel(asset.scene),
    bounds = new THREE.Box3().setFromObject(model),
    size = bounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(size.y) || size.y <= 0) return false;

  const scale = 0.94 / size.y,
    center = bounds.getCenter(new THREE.Vector3());
  model.name = "parchar-real-german-shepherd";
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  model.traverse((object) => {
    object.userData.sharedCompanionAsset = true;
    if (!object.isMesh) return;
    object.castShadow = object.receiveShadow = true;
  });

  const animate = createShepherdMotion(model),
    facing = new THREE.Group();
  // The imported rig faces +Z; companions in the scene face -Z.
  facing.rotation.y = Math.PI;
  facing.add(model);
  return companion.setDogModel(facing, animate);
}
