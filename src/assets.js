const PACK_BASE = 'assets/pixel-pack';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Не удалось загрузить изображение: ${src}`));
    img.src = src;
  });
}

export async function loadPixelPackAssets() {
  const res = await fetch(`${PACK_BASE}/atlas.json`);
  if (!res.ok) {
    throw new Error(`Не удалось загрузить atlas.json (${res.status})`);
  }
  const atlas = await res.json();

  const imageMap = new Map();
  const mapTextures = new Map();
  let mapTextureVersion = 1;

  const pathsToLoad = new Set([
    atlas.tiles.atlas,
    atlas.items.atlas,
  ]);
  for (const actor of Object.values(atlas.actors.entries)) {
    pathsToLoad.add(actor.atlas);
  }

  await Promise.all(
    Array.from(pathsToLoad).map(async (relPath) => {
      const img = await loadImage(`${PACK_BASE}/${relPath}`);
      imageMap.set(relPath, img);
    })
  );

  function getOrStartMapTextures(map) {
    if (!map || (!map.worldSrc && !map.radarSrc)) return null;
    let rec = mapTextures.get(map.id);
    if (!rec) {
      rec = {
        worldImg: null,
        radarImg: null,
        lowerWorldImg: null,
        lowerRadarImg: null,
        worldReady: false,
        radarReady: false,
        lowerReady: !map.lowerWorldSrc,
        version: mapTextureVersion,
      };
      mapTextures.set(map.id, rec);

      if (map.worldSrc) {
        loadImage(map.worldSrc)
          .then((img) => {
            rec.worldImg = img;
            rec.worldReady = true;
            mapTextureVersion += 1;
            rec.version = mapTextureVersion;
          })
          .catch(() => {});
      }
      if (map.radarSrc) {
        loadImage(map.radarSrc)
          .then((img) => {
            rec.radarImg = img;
            rec.radarReady = true;
            mapTextureVersion += 1;
            rec.version = mapTextureVersion;
          })
          .catch(() => {});
      }
      if (map.lowerWorldSrc) {
        loadImage(map.lowerWorldSrc)
          .then((img) => {
            rec.lowerWorldImg = img;
            rec.lowerReady = true;
            mapTextureVersion += 1;
            rec.version = mapTextureVersion;
          })
          .catch(() => {});
      }
      if (map.lowerRadarSrc) {
        loadImage(map.lowerRadarSrc)
          .then((img) => {
            rec.lowerRadarImg = img;
            mapTextureVersion += 1;
            rec.version = mapTextureVersion;
          })
          .catch(() => {});
      }
    }
    return rec;
  }

  return {
    atlas,
    images: imageMap,
    terrainImg: imageMap.get(atlas.tiles.atlas),
    itemsFxImg: imageMap.get(atlas.items.atlas),
    getActorImage(variant) {
      const entry = atlas.actors.entries[variant];
      return entry ? imageMap.get(entry.atlas) : null;
    },
    getMapTextures(map) {
      return getOrStartMapTextures(map);
    },
    preloadMaps(mapList) {
      for (const m of mapList) getOrStartMapTextures(m);
    },
    getMapTextureVersion() {
      return mapTextureVersion;
    },
  };
}
