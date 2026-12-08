// Endpoints are the two approaches to the same physical flight, in radar tiles.
// Direction describes the forward approach, independently of the engine's layer index.
export const FLOOR_PASSAGES = {
  de_mirage: [
    ['under_apps', 'Подземка · апартаменты', 64, 32, 61, 32, 0, 'down', 1.45],
    ['under_mid', 'Подземка · мид', 55, 54, 55, 57, 1, 'up', 1.5],
    ['palace_stairs', 'Паласы · лестница', 104, 81, 104, 85, 0, 'up', 1.5],
    ['palace_balcony', 'Паласы · балкон', 81, 93, 78, 93, 1, 'drop', 2.3],
  ],
  de_inferno: [
    ['apps_boiler', 'Апартаменты · котельная', 83, 92, 83, 95, 0, 'up', 1],
    ['apps_back', 'Апартаменты · задняя лестница', 84, 112, 84, 109, 0, 'up', 1],
    ['apps_balcony', 'Апартаменты · балкон', 104, 104, 107, 104, 1, 'drop', 1.4],
  ],
  de_nuke: [
    ['nuke_ramp', 'Рампа · нижняя площадка', 73, 38, 73, 42, 0, 'down', 1.95],
    ['nuke_secret', 'Секрет · лестница', 89, 94, 89, 90, 0, 'down', 1.25],
    ['nuke_vent', 'Вентиляция', 76, 72, 76, 74, 0, 'down', 1],
  ],
  de_vertigo: [
    ['vert_a_ramp', 'Рампа A', 82, 84, 80, 78, 1, 'up', 1.8],
    ['vert_mid', 'Мид · лестница', 51, 68, 51, 64, 1, 'up', 1.4],
    ['vert_b_stairs', 'Лестница B', 26, 55, 26, 50, 1, 'up', 1.5],
  ],
};

export function buildPassages(map, grids) {
  const specs = FLOOR_PASSAGES[map.id];
  if (!specs) return map.floorPortals;
  const ts = map.tileSize;
  return specs.map(([id, name, ax, ay, bx, by, fromLayer, direction, halfWidth]) => {
    const length = Math.hypot(bx - ax, by - ay);
    const nx = (bx - ax) / length, ny = (by - ay) / length;
    // Give both collision grids a shared landing at the seam. Preserve surrounding walls.
    for (let y = Math.floor(Math.min(ay, by) - halfWidth); y <= Math.ceil(Math.max(ay, by) + halfWidth); y++) {
      for (let x = Math.floor(Math.min(ax, bx) - halfWidth); x <= Math.ceil(Math.max(ax, bx) + halfWidth); x++) {
        const along = (x - ax) * nx + (y - ay) * ny;
        const across = Math.abs((x - ax) * ny - (y - ay) * nx);
        if (along < -0.5 || along > length + 0.5 || across > halfWidth) continue;
        if (along <= length / 2 + 1) grids[fromLayer][y][x] = 6;
        if (along >= length / 2 - 1) grids[1 - fromLayer][y][x] = 6;
      }
    }
    return { id, name, x: (ax + 0.5) * ts, y: (ay + 0.5) * ts,
      destX: (bx + 0.5) * ts, destY: (by + 0.5) * ts, fromLayer, toLayer: 1 - fromLayer,
      direction, halfWidth: halfWidth * ts, radius: halfWidth * ts };
  });
}
