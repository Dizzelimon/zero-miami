import { DEFAULT_KEYBINDS } from './data/config.js';
import { CS2_WEAPONS } from './data/weaponsCS2.js';
import {
  dispatchCommand,
  findNearestDoor,
  findNearestPickupItem,
  getActorWeaponInstance,
  getControlledActor,
} from './sim/simulation.js';

export function attachInputHandlers({
  canvas,
  getState,
  getCamera,
  getKeybinds,
  sendCommand,
  onToggleBuyMenu,
  onScoreboardToggle,
  onRadioToggle,
  isRadioOpen,
  onOpenChat,
  onToggleReplay,
  isReplaying,
  onAfterCommand,
}) {
  const keys = {
    up: false,
    down: false,
    left: false,
    right: false,
    walk: false,
    interact: false,
    shiftLook: false,
  };
  let mouseFire = false;
  let lastClientX = null;
  let lastClientY = null;
  let lastWheelMs = 0;

  function kb() {
    return (getKeybinds && getKeybinds()) || DEFAULT_KEYBINDS;
  }

  function emitCmd(cmd) {
    if (sendCommand) {
      sendCommand(cmd);
    } else {
      dispatchCommand(getState(), cmd);
    }
  }

  function syncMovementInput() {
    const state = getState();
    dispatchCommand(state, {
      type: 'INPUT_STATE',
      input: {
        up: keys.up,
        down: keys.down,
        left: keys.left,
        right: keys.right,
        walk: keys.walk,
        interact: keys.interact,
        shiftLook: keys.shiftLook,
        fire: mouseFire,
      },
    });
  }

  function clearAll() {
    keys.up = false;
    keys.down = false;
    keys.left = false;
    keys.right = false;
    keys.walk = false;
    keys.interact = false;
    keys.shiftLook = false;
    mouseFire = false;
    onScoreboardToggle?.(false);
    onRadioToggle?.(false);
    const state = getState();
    dispatchCommand(state, { type: 'CLEAR_INPUT' });
  }

  function refreshAimWorld() {
    if (lastClientX === null || lastClientY === null) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const viewX = ((lastClientX - rect.left) / rect.width) * canvas.width;
    const viewY = ((lastClientY - rect.top) / rect.height) * canvas.height;
    const cam = getCamera ? getCamera() : { x: 0, y: 0 };
    const state = getState();
    const worldX = Math.max(0, Math.min(state.map.width, viewX + cam.x));
    const worldY = Math.max(0, Math.min(state.map.height, viewY + cam.y));
    dispatchCommand(state, {
      type: 'INPUT_STATE',
      input: { aimX: worldX, aimY: worldY },
    });
  }

  function updateAimFromMouse(ev) {
    lastClientX = ev.clientX;
    lastClientY = ev.clientY;
    refreshAimWorld();
  }

  function isTypingInFormField(ev) {
    const tag = ev.target && ev.target.tagName ? ev.target.tagName.toUpperCase() : '';
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function onKeyDown(ev) {
    if (isTypingInFormField(ev)) return;
    const code = ev.code;
    const binds = kb();
    const state = getState();

    // Stop MVP replay cleanly on Escape
    if (code === 'Escape' && isReplaying && isReplaying()) {
      ev.preventDefault();
      onToggleReplay?.(false);
      return;
    }

    if (code === 'F9' && (state.phase === 'round_end' || state.phase === 'match_end')) {
      ev.preventDefault();
      onToggleReplay?.();
      return;
    }

    // Buy menu fast hotkeys: F1 Autobuy, F2 Rebuy
    if (state.phase === 'buy' && !state.paused) {
      if (code === 'F1') {
        ev.preventDefault();
        emitCmd({ type: 'AUTOBUY' });
        onAfterCommand?.();
        return;
      }
      if (code === 'F2') {
        ev.preventDefault();
        emitCmd({ type: 'REBUY' });
        onAfterCommand?.();
        return;
      }
    }

    // Hold Tab (or custom scoreboard key)
    if (code === binds.scoreboard || code === 'Tab') {
      ev.preventDefault();
      if (state.phase !== 'title') {
        onScoreboardToggle?.(true);
      }
      return;
    }

    // In-game LAN chat (Y = All, U = Team)
    if ((code === 'KeyY' || code === 'KeyU') && state.phase !== 'title' && !state.paused) {
      ev.preventDefault();
      onOpenChat?.(code === 'KeyU' ? 'team' : 'all');
      return;
    }

    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      keys.shiftLook = true;
      syncMovementInput();
      return;
    }

    if (code === binds.walk || code === 'ControlLeft' || code === 'AltLeft') {
      keys.walk = true;
      syncMovementInput();
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      ev.preventDefault();
      if (isRadioOpen && isRadioOpen()) {
        onRadioToggle?.(false);
        return;
      }
      dispatchCommand(state, { type: 'TOGGLE_PAUSE' });
      clearAll();
      onAfterCommand?.();
      return;
    }

    if (code === 'KeyM') {
      ev.preventDefault();
      dispatchCommand(state, { type: 'SET_SETTINGS', muted: !state.settings.muted });
      onAfterCommand?.();
      return;
    }

    if (code === 'KeyB' && state.phase === 'buy') {
      ev.preventDefault();
      onToggleBuyMenu?.();
      return;
    }

    // Radio menu quick selection (1..5 when Radio bar is open)
    if (isRadioOpen && isRadioOpen() && (state.phase === 'buy' || state.phase === 'live' || state.phase === 'planted')) {
      const radioMap = {
        Digit1: 'FOLLOW',
        Digit2: 'HOLD',
        Digit3: 'GO_A',
        Digit4: 'GO_B',
        Digit5: 'DROP_WEAPON',
      };
      if (radioMap[code]) {
        ev.preventDefault();
        emitCmd({ type: 'RADIO_COMMAND', radio: radioMap[code] });
        onRadioToggle?.(false);
        onAfterCommand?.();
        return;
      }
    }

    if (code === binds.radio && !ev.repeat && (state.phase === 'buy' || state.phase === 'live' || state.phase === 'planted')) {
      ev.preventDefault();
      onRadioToggle?.();
      return;
    }

    if (code === binds.reload && !ev.shiftKey) {
      ev.preventDefault();
      if (state.phase === 'round_end') {
        emitCmd({ type: 'NEXT_ROUND' });
        clearAll();
        onAfterCommand?.();
      } else if (state.phase === 'live' || state.phase === 'planted') {
        emitCmd({ type: 'RELOAD' });
        onAfterCommand?.();
      }
      return;
    }

    if (code === 'Space' && state.phase === 'buy') {
      ev.preventDefault();
      emitCmd({ type: 'SKIP_BUY' });
      onAfterCommand?.();
      return;
    }

    if (state.phase === 'buy' || state.phase === 'live' || state.phase === 'planted') {
      if (code === binds.drop && !ev.repeat) {
        ev.preventDefault();
        emitCmd({ type: 'DROP_ITEM' });
        onAfterCommand?.();
        return;
      }
      if (code === 'Digit1') {
        emitCmd({ type: 'SELECT_SLOT', slot: 'primary' });
        onAfterCommand?.();
        return;
      }
      if (code === 'Digit2') {
        emitCmd({ type: 'SELECT_SLOT', slot: 'secondary' });
        onAfterCommand?.();
        return;
      }
      if (code === 'Digit3') {
        emitCmd({ type: 'SELECT_SLOT', slot: 'melee' });
        onAfterCommand?.();
        return;
      }
      // Key 4: equip/cycle held grenades in hand just like CS2!
      if (code === (binds.grenadeSlot || 'Digit4') || code === 'Digit4') {
        ev.preventDefault();
        emitCmd({ type: 'SELECT_SLOT', slot: 'grenade' });
        onAfterCommand?.();
        return;
      }
      if (code === 'Digit5') {
        emitCmd({ type: 'SELECT_SLOT', slot: 'c4' });
        onAfterCommand?.();
        return;
      }
      if (code === 'KeyX') {
        emitCmd({ type: 'SELECT_SLOT', slot: 'zeus' });
        onAfterCommand?.();
        return;
      }
    }

    if (state.phase === 'live' || state.phase === 'planted') {
      const shortThrow = Boolean(ev.shiftKey || keys.walk);
      if (code === binds.smoke) {
        ev.preventDefault();
        emitCmd({ type: 'THROW_GRENADE', grenadeType: 'smoke', shortThrow });
        onAfterCommand?.();
        return;
      }
      if (code === binds.flash) {
        ev.preventDefault();
        emitCmd({ type: 'THROW_GRENADE', grenadeType: 'flashbang', shortThrow });
        onAfterCommand?.();
        return;
      }
      if (code === binds.he) {
        ev.preventDefault();
        emitCmd({ type: 'THROW_GRENADE', grenadeType: 'he', shortThrow });
        onAfterCommand?.();
        return;
      }
      if (code === binds.fire) {
        ev.preventDefault();
        emitCmd({ type: 'THROW_GRENADE', grenadeType: 'fire_nade', shortThrow });
        onAfterCommand?.();
        return;
      }
      if (code === binds.decoy) {
        ev.preventDefault();
        emitCmd({ type: 'THROW_GRENADE', grenadeType: 'decoy', shortThrow });
        onAfterCommand?.();
        return;
      }
    }

    if (code === binds.interact && !ev.repeat) {
      const ctrl = getControlledActor(state);
      if ((state.phase === 'live' || state.phase === 'planted') && ctrl && !ctrl.alive) {
        ev.preventDefault();
        emitCmd({ type: 'TAKE_CONTROL_BOT' });
        onAfterCommand?.();
        return;
      }
      if (ctrl && ctrl.alive && (state.phase === 'buy' || state.phase === 'live' || state.phase === 'planted')) {
        const downedEnemy = state.actors.find(
          (a) => a.alive && a.team !== ctrl.team && (a.layer || 0) === (ctrl.layer || 0) && a.downedTimer > 0 && Math.hypot(a.x - ctrl.x, a.y - ctrl.y) <= 44
        );
        if (downedEnemy) {
          emitCmd({ type: 'EXECUTE_DOWNED' });
          onAfterCommand?.();
        } else {
          const nearDoor = findNearestDoor(state, ctrl, 44);
          if (nearDoor) {
            const movingFast = Math.hypot(ctrl.vx || 0, ctrl.vy || 0) > 100 || state.mode === 'hotline';
            emitCmd({ type: 'INTERACT_DOOR', kick: movingFast });
            onAfterCommand?.();
          } else {
            const nearItem = findNearestPickupItem(state, ctrl, 48);
            if (nearItem) {
              emitCmd({ type: 'PICKUP_ITEM' });
              onAfterCommand?.();
            }
          }
        }
      }
    }

    if (code === binds.up || code === 'ArrowUp') keys.up = true;
    if (code === binds.down || code === 'ArrowDown') keys.down = true;
    if (code === binds.left || code === 'ArrowLeft') keys.left = true;
    if (code === binds.right || code === 'ArrowRight') keys.right = true;
    if (code === binds.interact) keys.interact = true;

    syncMovementInput();
  }

  function onKeyUp(ev) {
    const code = ev.code;
    const binds = kb();
    if (code === binds.scoreboard || code === 'Tab') {
      ev.preventDefault();
      onScoreboardToggle?.(false);
      return;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') keys.shiftLook = false;
    if (code === binds.walk || code === 'ControlLeft' || code === 'AltLeft') keys.walk = false;
    if (code === binds.up || code === 'ArrowUp') keys.up = false;
    if (code === binds.down || code === 'ArrowDown') keys.down = false;
    if (code === binds.left || code === 'ArrowLeft') keys.left = false;
    if (code === binds.right || code === 'ArrowRight') keys.right = false;
    if (code === binds.interact) keys.interact = false;
    syncMovementInput();
  }

  function onMouseMove(ev) {
    updateAimFromMouse(ev);
  }

  function onMouseDown(ev) {
    updateAimFromMouse(ev);
    const state = getState();
    const ctrl = getControlledActor(state);
    if (ev.button === 0) {
      if ((state.phase === 'live' || state.phase === 'planted') && ctrl && !ctrl.alive) {
        emitCmd({ type: 'CYCLE_SPECTATE' });
        onAfterCommand?.();
        return;
      }
      mouseFire = true;
      syncMovementInput();
    } else if (ev.button === 2) {
      ev.preventDefault();
      if (ctrl && ctrl.alive && (state.phase === 'live' || state.phase === 'planted')) {
        if (ctrl.activeSlot === 'grenade') {
          emitCmd({ type: 'THROW_HELD_GRENADE', x: state.input.aimX, y: state.input.aimY, shortThrow: true });
        } else if (ctrl.activeSlot === 'melee') {
          emitCmd({ type: 'KNIFE_HEAVY' });
        } else {
          const w = getActorWeaponInstance(ctrl);
          const cfg = w ? CS2_WEAPONS[w.id] : null;
          if (cfg && cfg.hasScope) {
            emitCmd({ type: 'TOGGLE_SCOPE' });
          } else if (cfg && (cfg.canToggleSilencer || cfg.canBurst)) {
            emitCmd({ type: 'TOGGLE_ALT_FIRE' });
          } else {
            emitCmd({ type: 'THROW_GRENADE', grenadeType: 'smoke', shortThrow: Boolean(keys.walk) });
          }
        }
        onAfterCommand?.();
      }
    } else if (ev.button === 1) {
      ev.preventDefault();
      emitCmd({ type: 'LOCK_OR_PING', x: state.input.aimX, y: state.input.aimY });
      onAfterCommand?.();
    }
  }

  function onMouseUp(ev) {
    if (ev.button === 0) {
      mouseFire = false;
      syncMovementInput();
    }
  }

  // Mouse wheel switches weapons & grenades cleanly just like CS2!
  function onWheel(ev) {
    const state = getState();
    if (state.paused || (state.phase !== 'buy' && state.phase !== 'live' && state.phase !== 'planted')) return;
    ev.preventDefault();
    const now = performance.now();
    if (now - lastWheelMs < 75) return;
    lastWheelMs = now;
    const dir = ev.deltaY > 0 ? 1 : -1;
    emitCmd({ type: 'CYCLE_WEAPON', dir });
    onAfterCommand?.();
  }

  function onContextMenu(ev) {
    ev.preventDefault();
  }

  function onVisibilityChange() {
    if (document.hidden) {
      clearAll();
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearAll);
  document.addEventListener('visibilitychange', onVisibilityChange);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('contextmenu', onContextMenu);

  return {
    clearAll,
    refreshAimWorld,
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
    },
  };
}
