// Live references to three.js objects, so the capture code can read world positions
// and render the scene content without going through React.
export const registry = {
  content: null, // THREE.Group containing everything that should appear in renders
  actors: {},   // actorId -> { root, offset, joints: {name: Object3D}, markers: {name: Object3D} }
  props: {},    // propInstId -> Object3D
};

export function actorEntry(id) {
  return (registry.actors[id] ||= { root: null, offset: null, joints: {}, markers: {} });
}
