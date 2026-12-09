import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinnedModel } from "three/addons/utils/SkeletonUtils.js";

export async function loadAstronautAsset(renderer) {
  const textures = new KTX2Loader()
    .setTranscoderPath("/vendor/basis/")
    .detectSupport(renderer);
  try {
    const loader = new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .setKTX2Loader(textures);
    return await loader.loadAsync("/models/astronaut-lod1.glb");
  } finally {
    textures.dispose();
  }
}

export function upgradeExplorer(avatar, asset, onRigReady = () => {}) {
  if (!avatar?.group || avatar.group.userData.realAstronaut || !asset?.scene)
    return false;
  const astronaut = cloneSkinnedModel(asset.scene),
    bounds = new THREE.Box3().setFromObject(astronaut),
    height = Math.max(0.01, bounds.getSize(new THREE.Vector3()).y),
    scale = 2.08 / height;
  astronaut.name = "realistic-eva-astronaut";
  astronaut.rotation.y = Math.PI;
  astronaut.scale.setScalar(scale);
  astronaut.position.y = -bounds.min.y * scale;
  astronaut.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = object.receiveShadow = true;
    object.userData.sharedAstronautAsset = true;
  });

  const bones = {
    leftArm: astronaut.getObjectByName("upperarm_L"),
    rightArm: astronaut.getObjectByName("upperarm_R"),
    leftLeg: astronaut.getObjectByName("thigh_L"),
    rightLeg: astronaut.getObjectByName("thigh_R"),
    rightHand: astronaut.getObjectByName("hand_R"),
  };
  if (!bones.leftArm || !bones.rightArm || !bones.rightHand) return false;

  const fallback = new Set(avatar.fallbackChildren || []);
  avatar.arms = [bones.leftArm, bones.rightArm];
  avatar.legs = [bones.leftLeg, bones.rightLeg].filter(Boolean);
  avatar.toolAnchor = bones.rightHand;
  avatar.astronaut = astronaut;
  onRigReady();
  avatar.group.add(astronaut);
  for (const child of fallback) {
    avatar.group.remove(child);
    child.traverse((object) => {
      object.geometry?.dispose();
      for (const material of [].concat(object.material || []))
        material.dispose?.();
    });
  }
  avatar.fallbackChildren = [];
  avatar.group.userData.realAstronaut = true;

  const mixer = new THREE.AnimationMixer(astronaut),
    clips = asset.animations || [],
    idle = clips.find((clip) => /idle/i.test(clip.name)),
    walk = clips.find((clip) => /walk/i.test(clip.name));
  const idleAction = idle ? mixer.clipAction(idle) : null,
    walkAction = walk ? mixer.clipAction(walk) : null;
  idleAction?.setEffectiveWeight(1).play();
  walkAction?.setEffectiveWeight(0).play();
  let previousTime = 0,
    walkWeight = 0;
  avatar.animate = (time, speed) => {
    const delta = Math.max(0, Math.min(0.1, time - previousTime));
    previousTime = time;
    const movement = THREE.MathUtils.clamp((Number(speed) || 0) / 2.8, 0, 1);
    walkWeight += (movement - walkWeight) * (1 - Math.exp(-delta * 7));
    idleAction?.setEffectiveWeight(1 - walkWeight);
    walkAction?.setEffectiveTimeScale(0.62 + movement * 0.2);
    walkAction?.setEffectiveWeight(walkWeight);
    mixer.update(delta);
  };
  avatar.mixer = mixer;
  return true;
}
