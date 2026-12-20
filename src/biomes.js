export const biomes = [
  {
    name: '星夜浅湾', depth: 12, coast: 'harbour', terrain: 'garden',
    tint: [1, 1, 1], swell: 1, fog: 0x065478, sky: 0x537fb0, light: 0xffdfad,
    coral: [0xff584e, 0xffb346, 0xff779d], colonies: 132, rays: 0, jellies: 0, fish: 90,
    species: ['小丑鱼', '绿海龟'],
    way: [[-8, 4.6, 6], [-8, 6, -2], [1.3, 7.8, -8], [-2, 8.4, -17], [-1, 9, -24], [4, 10.5, -31]]
  },
  {
    name: '翡翠森林', depth: 17, coast: 'kelp', terrain: 'kelp',
    tint: [0.72, 1.23, 0.92], swell: 0.66, fog: 0x035248, sky: 0x69bca4, light: 0xffefb7,
    coral: [0x57dfab, 0xfad549, 0xff824e], colonies: 65, rays: 0, jellies: 0, fish: 180,
    species: ['草海龙', '沙丁鱼'],
    way: [[4, 5.3, -47], [1, 8, -39], [-7, 11, -31], [2, 13.7, -20], [5, 14.5, -10], [-3, 15.7, 0]]
  },
  {
    name: '潮汐红树林', depth: 9, coast: 'roots', terrain: 'mangrove',
    tint: [1.09, 1.02, 0.9], swell: 0.42, fog: 0x215d51, sky: 0x995746, light: 0xffd08b,
    colonies: 0, rays: 0, jellies: 0, fish: 120,
    species: ['射水鱼', '海马'],
    way: [[2.2, 3.6, -49], [5, 4.6, -39], [-3, 5.5, -29], [-5.5, 6.5, -18], [2, 7, -8], [5, 7.6, 3]]
  },
  {
    name: '远洋鲸歌', depth: 24, coast: 'open', terrain: 'wreck',
    tint: [0.85, 1, 1.18], swell: 1.32, fog: 0x073774, sky: 0x667faf, light: 0xbadaff,
    colonies: 0, rays: 3, jellies: 0, fish: 300,
    species: ['沙丁鱼', '蝠鲼', '座头鲸'],
    way: [[-9, 6, 19], [-4, 8.5, 10], [8, 10.6, 0], [6, 14.3, -11], [5, 18.4, -24], [6, 21, -38]]
  },
  {
    name: '深海星渊', depth: 32, coast: 'mist', terrain: 'canyon',
    tint: [1.12, 0.76, 1.14], swell: 0.98, fog: 0x020611, sky: 0x282437, light: 0xb69aff,
    colonies: 0, rays: 0, jellies: 24, fish: 132,
    species: ['太平洋黄金水母', '灯笼鱼'],
    way: [[-1, 5.4, 26], [-7, 9.8, 12], [1.6, 15.5, 0], [4, 20.8, -14], [0.7, 25, -27], [-5, 29, -41]]
  }
]
