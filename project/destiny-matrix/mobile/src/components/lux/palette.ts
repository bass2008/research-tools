import { c, getScheme, tokens } from '../../theme/scheme';

export const lux = tokens({
  paper: '#fffaf0', background: '#eee6d6', ink: '#252c35', teal: '#087b75',
  night: '#082f32', nightDeep: '#031d23', gold: '#ac8129', goldLight: '#efd39a',
  goldDark: '#79551d', line: '#c8ac70', cream: '#fff3d7', muted: '#766c5b',
});
export const goldFoil = ['#8f6a28', '#b78d3e', '#e4c47c', '#b38b3d', '#94702d'] as const;
export const lightFoil = ['#bc9149', '#f7df9d', '#fff4d0', '#ceaa64', '#f0d591'] as const;

type Fill = readonly [string, string, ...string[]];
// The light scheme follows the site: every main action is teal, on paper and on the navy plinths alike.
export function buttonFill(gold: boolean): Fill {
  if (getScheme() === 'gold') return gold ? lightFoil : ['#20938b', '#087b75', '#064d4d'];
  return ['#14a198', '#0e8f88', '#0b7a74'];
}
export const buttonInk = (gold: boolean) => (getScheme() === 'gold' ? (gold ? '#382a16' : '#fff3d7') : '#ffffff');
export const ringFill = (): Fill => goldFoil.map(color => c(color)) as unknown as Fill;
