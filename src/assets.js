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
  if (!res.ok && res.status !== 404) {
    throw new Error(`Не удалось загрузить atlas.json (${res.status})`);
  }
  const atlas = res.ok ? await res.json() : {
    tiles: {}, items: { entries: {} }, actors: { entries: {} }, effects: { smoke: { frames: [] } },
  };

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
    Array.from(pathsToLoad).filter(Boolean).map(async (relPath) => {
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

  const radarCache = new WeakMap();
  function getRadarCanvas(map, layer = 0) {
    let cached = radarCache.get(map);
    if (!cached || cached.version !== map.editVersion) {
      cached = { version: map.editVersion, layers: [] };
      radarCache.set(map, cached);
    }
    if (cached.layers[layer]) return cached.layers[layer];
    const canvas = document.createElement('canvas');
    canvas.width = map.cols;
    canvas.height = map.rows;
    const ctx = canvas.getContext('2d');
    const tiles = layer === 1 && map.lowerTiles ? map.lowerTiles : map.tiles;
    const palette = ['#657582', '#141722', '#9a8664', '#ac9270', '#80abb6', '#899bac', '#d5b58b', '#809086'];
    for (let y = 0; y < map.rows; y++) {
      for (let x = 0; x < map.cols; x++) {
        ctx.fillStyle = palette[tiles[y][x]];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    cached.layers[layer] = canvas;
    return canvas;
  }

  return {
    atlas,
    getRadarCanvas,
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
