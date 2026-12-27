// What the stage says when there is something you should know: it is empty, or the shot is locked.
import React from 'react';
import { Clapperboard, Lock, UserPlus } from 'lucide-react';
import { useStore, useShot } from '../store.js';
import { anyReady } from '../engines.js';
import { Icon, Menu } from './kit.jsx';

export function LockedBar() {
  const shot = useShot();
  if (!shot.locked) return null;
  return <div className="lockbar"><Icon as={Lock} size={14} /><span>This shot’s design is locked.</span><div className="grow" /><button className="small" onClick={() => useStore.getState().setShotLocked(shot.id, false)}>Unlock</button></div>;
}

/** Make a new character, put it in the shot and open it with its name ready to type. */
const newCharacter = () => {
  const st = useStore.getState();
  const id = st.addCharacter();
  st.addActor(id);
  if (!st.panels.left) st.togglePanel('left');
  st.setUi({ libEdit: { tab: 'characters', id, fresh: true } });
};

export function EmptyStage({ pipelines }) {
  const shot = useShot();
  const cast = useStore((s) => s.library.characters);
  const untouched = useStore((s) => s.project.shots.every((x) => !x.actors.length && !x.props.length));
  const { addActor, setUi } = useStore.getState();
  if (shot.actors.length || shot.props.length || shot.locked) return null;
  const d = pipelines.data;
  const ready = anyReady(d);
  return (
    <div className="empty-stage">
      <h2>{untouched ? 'Block your first shot' : 'This shot is empty'}</h2>
      <p>Place your characters, pose them and set the camera. Setter Stage turns that into a frame, then a clip.</p>
      <div className="row">
        {cast.length
          ? <Menu className="strong" chevron items={[...cast.map((c) => ({ label: c.name, run: () => addActor(c.id) })), '-', { label: 'New character', icon: UserPlus, run: newCharacter }]}><Icon as={UserPlus} />Add a character</Menu>
          : <button className="strong" onClick={newCharacter}><Icon as={UserPlus} />Add a character</button>}
        {untouched && <button onClick={() => setUi({ win: 'starters' })}><Icon as={Clapperboard} />Open a starter film</button>}
      </div>
      {d && !ready && <p className="engine-note">Nothing is set up to generate images yet. You can block shots without it. <button className="link" onClick={() => setUi({ settings: d.comfy?.canStart ? 'comfy' : 'fal' })}>Set up now</button></p>}
    </div>
  );
}
