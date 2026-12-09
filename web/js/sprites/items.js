// Pixel art grids: item icons (16x16 idle x2). item_awaken_stone = 각성석.

const ITEM_AWAKEN_STONE = [
  '................',
  '..0....000......',
  '.090..0rfk0.....',
  '.0r900rrfkk0....',
  '.0900frrfkke0...',
  '..00ffrrfkke0...',
  '...0ffrrfnke0...',
  '...0ffrrfkke0...',
  '...0ffrrfkke0...',
  '....0frnfkk0.0..',
  '....0frrfmk0090.',
  '....0frrfkk09r0.',
  '....0ffffee0090.',
  '.....0fffe0..0..',
  '......0000......',
  '................',
];

const ITEM_AWAKEN_STONE_2 = [
  '................',
  '........0...000.',
  '.......0f0.09r0.',
  '......0rfk0.090.',
  '.....0rrfkk0.0..',
  '....0frrfkke0...',
  '...0ffrrfkke0...',
  '...0ffrrfnke0...',
  '...0ffrrfkke0...',
  '..00ffrrfkke0...',
  '.0900frnfkk0....',
  '.0r90frrfmk0....',
  '.0900frrfkk0....',
  '..0.0ffffee0....',
  '.....000000.....',
  '................',
];

export const ITEM_SPRITES = {
  item_awaken_stone: { w: 16, h: 16, frames: { idle: [ITEM_AWAKEN_STONE, ITEM_AWAKEN_STONE_2] } },
};
