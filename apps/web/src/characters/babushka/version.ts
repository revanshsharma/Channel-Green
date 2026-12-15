/**
 * Which Babushka a scene shows. The corner guide and the map keep the small pixel sprite;
 * cutscenes use the close-up. Pure, so the choice can be tested without a browser.
 */
export type BabushkaScene = 'corner' | 'map' | 'cutscene';
export type BabushkaVersion = 'sprite' | 'closeup';

export function versionFor(scene: BabushkaScene): BabushkaVersion {
  return scene === 'cutscene' ? 'closeup' : 'sprite';
}
