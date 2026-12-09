import * as THREE from "three";

export const SHIP_SURFACE_OFFSET = 2.42;

const ARTWORK_URL = "/assets/spacecraft-orange-spherical.webp";
let artworkTexture = null,
  artworkReady = false;
const waitingSprites = new Set();

function loadArtwork() {
  if (artworkTexture) return artworkTexture;
  if (typeof document === "undefined") {
    artworkTexture = new THREE.Texture();
    return artworkTexture;
  }
  artworkTexture = new THREE.TextureLoader().load(
    ARTWORK_URL,
    (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = true;
      texture.needsUpdate = true;
      artworkReady = true;
      for (const sprite of waitingSprites) sprite.visible = true;
      waitingSprites.clear();
    },
    undefined,
    () => waitingSprites.clear(),
  );
  artworkTexture.colorSpace = THREE.SRGBColorSpace;
  return artworkTexture;
}

export function createTravelShip(textureOverride = null) {
  const ship = new THREE.Group();
  ship.name = "parchar-rocket-ship";

  const texture = textureOverride || loadArtwork(),
    sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        color: "#ffffff",
        transparent: true,
        alphaTest: 0.025,
        depthWrite: false,
        toneMapped: false,
      }),
    );
  sprite.name = "spacecraft-reference-sprite";
  sprite.scale.set(3.9, 3.9, 1);
  sprite.frustumCulled = false;
  sprite.visible = Boolean(textureOverride || artworkReady);
  ship.add(sprite);
  if (!sprite.visible) waitingSprites.add(sprite);

  ship.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
    ship.userData.enginePower = power;
  };
  ship.userData.setEnginePower(0);
  return ship;
}
