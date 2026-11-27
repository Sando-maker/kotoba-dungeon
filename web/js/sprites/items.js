// Pixel art grids: item icons (16x16 idle x2). item_awaken_stone = 각성석.

const ITEM_AWAKEN_STONE = [
  '................',
  '.............0..',
  '.....00000..090.',
  '....0fffff0..0..',
  '...044ff4fe0....',
  '..0444ffffee00..',
  '.04444444444440.',
  '.0fffffffeeee0..',
  '..0f4ffffeeee0..',
  '...0f4fffeee0...',
  '....0f4ffee0....',
  '...0.0fffe0.....',
  '..090.0ff0......',
  '...0...00.......',
  '................',
  '................',
];

const ITEM_AWAKEN_STONE_2 = [
  '................',
  '...0............',
  '..09000000......',
  '...00fffff0.....',
  '...044f4ffe0....',
  '..0444ffffee00..',
  '.04444444444440.',
  '.0fffffffeeee0..',
  '..0f4ffffeeee0..',
  '...044fffeee0...',
  '....0f4ffee00...',
  '.....0fffe0090..',
  '......0ff0..0...',
  '.......00.......',
  '................',
  '................',
];

export const ITEM_SPRITES = {
  item_awaken_stone: { w: 16, h: 16, frames: { idle: [ITEM_AWAKEN_STONE, ITEM_AWAKEN_STONE_2] } },
};
