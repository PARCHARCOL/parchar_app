/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinnedModel } from "three/addons/utils/SkeletonUtils.js";

let patchTexture = null;

function getPatchTexture() {
  if (patchTexture || typeof document === "undefined") return patchTexture;
  patchTexture = new THREE.TextureLoader().load("/assets/parchar-uniform-patch.webp");
  patchTexture.colorSpace = THREE.SRGBColorSpace;
  return patchTexture;
}

export async function loadAstronautAsset(renderer) {
  const textures = new KTX2Loader()
    .setTranscoderPath("/vendor/basis/")
    .detectSupport(renderer);
  try {
    const loader = new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .setKTX2Loader(textures);
    return await loader.loadAsync("/models/parchar-astronaut.glb");
  } finally {
    textures.dispose();
  }
}

export function upgradeExplorer(avatar, asset, onRigReady = () => {}, { variant = "man" } = {}) {
  if (!avatar?.group || avatar.group.userData.realAstronaut || !asset?.scene)
    return false;
  const astronaut = cloneSkinnedModel(asset.scene),
    armature = astronaut.getObjectByName("Armature"),
    dimensions = String(armature?.userData?.dimensions_m || "")
      .split("x")
      .map(Number),
    sourceHeight = dimensions[2] || 1.9,
    scale = 2.08 / sourceHeight;
  astronaut.name = "realistic-eva-astronaut";
  astronaut.rotation.y = Math.PI;
  astronaut.scale.setScalar(scale);
  astronaut.position.set(0, 0, 0);
  astronaut.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = object.receiveShadow = true;
    object.userData.sharedAstronautAsset = true;
    const materials = [].concat(object.material || []).map((material) => {
      const suitMaterial = material.clone();
      suitMaterial.color.set(variant === "woman" ? "#a85e79" : "#b9782d");
      return suitMaterial;
    });
    object.material = Array.isArray(object.material) ? materials : materials[0];
  });

  const bones = {
    leftArm: astronaut.getObjectByName("LeftArm"),
    rightArm: astronaut.getObjectByName("RightArm"),
    leftLeg: astronaut.getObjectByName("LeftUpLeg"),
    rightLeg: astronaut.getObjectByName("RightUpLeg"),
    rightHand: astronaut.getObjectByName("RightHand"),
    spine: astronaut.getObjectByName("Spine02"),
    head: astronaut.getObjectByName("Head"),
  };
  if (variant === "woman") {
    const hips = astronaut.getObjectByName("Hips"),
      spine = astronaut.getObjectByName("Spine01");
    if (hips) hips.scale.x *= 1.07;
    if (spine) spine.scale.x *= 0.94;
  }
  if (!bones.leftArm || !bones.rightArm || !bones.rightHand) return false;

  const chest = bones.spine;
  if (chest) {
    const backing = new THREE.Mesh(
      new THREE.CircleGeometry(3.15, 48),
      new THREE.MeshStandardMaterial({ color: "#152133", roughness: 0.92 }),
    );
    backing.name = "parchar-uniform-patch-backing";
    backing.position.set(-8, 25, 17.3);
    backing.rotation.y = -0.05;
    chest.add(backing);
    const patch = new THREE.Mesh(
      new THREE.CircleGeometry(2.8, 64),
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        map: getPatchTexture(),
        transparent: true,
        roughness: 0.9,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
    );
    patch.name = "parchar-uniform-patch";
    patch.position.set(-8, 25, 17.5);
    patch.rotation.y = -0.05;
    patch.userData.textureUrl = "/assets/parchar-uniform-patch.webp";
    patch.material.polygonOffset = true;
    patch.material.polygonOffsetFactor = -1;
    chest.add(patch);
  }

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
    walk = clips.find((clip) => /walk/i.test(clip.name)),
    run = clips.find((clip) => /run/i.test(clip.name));
  const idleAction = idle ? mixer.clipAction(idle) : null,
    walkAction = walk ? mixer.clipAction(walk) : null,
    runAction = run ? mixer.clipAction(run) : null,
    baseSpineRotation = bones.spine?.rotation.x || 0,
    baseHeadRotation = bones.head?.rotation.y || 0;
  idleAction?.setEffectiveWeight(1).play();
  walkAction?.setEffectiveWeight(0).play();
  runAction?.setEffectiveWeight(0).play();
  let previousTime = 0,
    walkWeight = 0,
    runWeight = 0;
  avatar.animate = (time, speed) => {
    const delta = Math.max(0, Math.min(0.1, time - previousTime));
    previousTime = time;
    const movement = THREE.MathUtils.clamp((Number(speed) || 0) / 2.8, 0, 1);
    const nextRun = THREE.MathUtils.clamp((movement - 0.72) / 0.28, 0, 1),
      nextWalk = movement * (1 - nextRun);
    walkWeight += (nextWalk - walkWeight) * (1 - Math.exp(-delta * 6));
    runWeight += (nextRun - runWeight) * (1 - Math.exp(-delta * 6));
    idleAction?.setEffectiveWeight(Math.max(0, 1 - walkWeight - runWeight));
    walkAction?.setEffectiveTimeScale(0.72 + movement * 0.32);
    walkAction?.setEffectiveWeight(walkWeight);
    runAction?.setEffectiveTimeScale(0.7 + movement * 0.35);
    runAction?.setEffectiveWeight(runWeight);
    mixer.update(delta);
    if (bones.spine) {
      bones.spine.rotation.x =
        baseSpineRotation + Math.sin(time * 1.1) * 0.012 * (1 - walkWeight - runWeight);
    }
    if (bones.head) {
      bones.head.rotation.y =
        baseHeadRotation + Math.sin(time * 0.42) * 0.022 * (1 - walkWeight - runWeight);
    }
  };
  avatar.mixer = mixer;
  return true;
}
