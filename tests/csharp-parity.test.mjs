import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createGameState, dispatchCommand, consumeEvents, stepSimulation, createCompactNetSnapshot } from '../src/sim/simulation.js';

test('C# replays the original match snapshots for each ruleset', async () => {
  const temp = await mkdtemp(path.join(tmpdir(), 'zero-parity-'));
  try {
    const file = path.join(temp, 'snapshots.json');
    execFileSync('dotnet', ['run', '--project', 'csharp', '-c', 'Release', '--', '--parity', file]);
    const actual = JSON.parse(await readFile(file, 'utf8'));
    const matches = [['de_mirage', 'competitive', 'CT'], ['de_nuke', 'wingman', 'T'], ['cs_office', 'hotline', 'CT']];
    for (const [run, [mapId, mode, playerSide]] of matches.entries()) {
      const options = { mapId, mode, playerSide };
      const state = createGameState({ ...options, rng: () => 0.42 });
      let index = 0;
      const capture = () => assert.deepEqual(actual[run][index++], JSON.parse(JSON.stringify(createCompactNetSnapshot(state))));
      for (const cmd of [{ ...options, type: 'START_MATCH' }, { type: 'BUY_ITEM', itemId: 'kevlar' },
        { type: 'SKIP_BUY' }, { type: 'INPUT_STATE', input: { right: true, fire: true, aimX: 900, aimY: 720 } }]) {
        dispatchCommand(state, cmd);
        consumeEvents(state);
        capture();
      }
      for (let tick = 0; tick < 90; tick++) {
        stepSimulation(state, 1 / 60);
        consumeEvents(state);
        if ([0, 5, 59, 89].includes(tick)) capture();
      }
    }
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
