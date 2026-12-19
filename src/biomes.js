export const biomes = [
  {
    name: '星夜浅湾', depth: 12, coast: 'harbour', terrain: 'garden',
    tint: [1, 1, 1], swell: 1, fog: 0x065478, sky: 0x537fb0, light: 0xffdfad,
    coral: [0xff584e, 0xffb346, 0xff779d], colonies: 132, rays: 0, jellies: 0, fish: 55,
    species: ['小丑鱼', '绿海龟'],
    way: [[-6, 5.5, -17], [-2, 8.2, -24], [4, 10.5, -31]]
  },
  {
    name: '翡翠森林', depth: 17, coast: 'islands', terrain: 'kelp',
    tint: [0.72, 1.23, 0.92], swell: 0.66, fog: 0x035248, sky: 0x69bca4, light: 0xffefb7,
    coral: [0x57dfab, 0xfad549, 0xff824e], colonies: 65, rays: 0, jellies: 0, fish: 120,
    species: ['草海龙', '沙丁鱼'],
    way: [[3, 6.8, -18], [5, 11.2, -26], [-1, 14.6, -33]]
  },
  {
    name: '潮汐红树林', depth: 9, coast: 'roots', terrain: 'mangrove',
    tint: [1.22, 1.04, 0.7], swell: 0.42, fog: 0x215d51, sky: 0xac8166, light: 0xffd08b,
    colonies: 0, rays: 0, jellies: 0, fish: 77,
    species: ['射水鱼', '海马'],
    way: [[3.5, 4.6, -13], [-3.5, 6.5, -21], [2.5, 8.0, -29]]
  },
  {
    name: '远洋鲸歌', depth: 24, coast: 'open', terrain: 'wreck',
    tint: [0.85, 1, 1.18], swell: 1.32, fog: 0x073774, sky: 0x667faf, light: 0xbadaff,
    colonies: 0, rays: 3, jellies: 0, fish: 215,
    species: ['沙丁鱼', '蝠鲼', '座头鲸'],
    way: [[4, 8.5, -19], [8, 13.5, -27], [7.5, 19.2, -35]]
  },
  {
    name: '深海星渊', depth: 32, coast: 'open', terrain: 'canyon',
    tint: [1.12, 0.76, 1.14], swell: 0.98, fog: 0x110f39, sky: 0x695692, light: 0xb69aff,
    colonies: 0, rays: 0, jellies: 22, fish: 90,
    species: ['太平洋黄金水母', '灯笼鱼'],
    way: [[4.5, 10.5, -23], [3, 18.2, -29], [-3.5, 25.5, -35]]
  }
]
