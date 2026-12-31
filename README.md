# prismarine-rng
[![NPM version](https://img.shields.io/npm/v/prismarine-rng.svg)](http://npmjs.com/package/prismarine-rng)
[![Build Status](https://github.com/PrismarineJS/prismarine-rng/workflows/CI/badge.svg)](https://github.com/PrismarineJS/prismarine-rng/actions?query=workflow%3A%22CI%22)
[![Discord](https://img.shields.io/badge/chat-on%20discord-brightgreen.svg)](https://discord.gg/GsEFRM8)
[![Gitter](https://img.shields.io/badge/chat-on%20gitter-brightgreen.svg)](https://gitter.im/PrismarineJS/general)
[![Irc](https://img.shields.io/badge/chat-on%20irc-brightgreen.svg)](https://irc.gitter.im/)
[![Try it on gitpod](https://img.shields.io/badge/try-on%20gitpod-brightgreen.svg)](https://gitpod.io/#https://github.com/PrismarineJS/prismarine-rng)

Collection of utilities to work with Minecraft RNG (Java LCG, `java.util.Random`, player seed cracking, enchantment prediction, and overworld biome/structure generation).

## Installation

```sh
npm install prismarine-rng
```

## Usage

```js
const mcData = require('minecraft-data')('1.16.4')
const { Random, createWorldGenerator } = require('prismarine-rng')

const rand = new Random(12345n)
console.log(rand.nextInt(10))

async function inspectSeed () {
  const generator = await createWorldGenerator(mcData, -7621051612768298496n, 'overworld')
  console.log('Biome at (0, 0):', generator.biomeAt(0, 0))
  console.log('Strongholds:', generator.getStrongholds())
  generator.delete()
}

inspectSeed()
```

## API

### `LCG`

Linear congruential generator (`seed = (seed * multiplier + addend) mod modulus`) operating on `BigInt` values, where `modulus` must be a power of two.

- `new LCG(multiplier, addend, modulus)` — Creates an LCG instance (`BigInt` parameters).
- `LCG.JAVA` — Preset Java `java.util.Random` LCG (`multiplier = 0x5DEECE66Dn`, `addend = 0xBn`, `modulus = 1n << 48n`).
- `LCG.MMIX` — Preset 64-bit Knuth MMIX LCG (`multiplier = 6364136223846793005n`, `addend = 1442695040888963407n`, `modulus = 1n << 64n`).
- `lcg.nextSeed(seed)` — Advances `seed` (`BigInt`) by one step and returns the next `BigInt` seed.
- `lcg.combine(steps)` — Returns a new `LCG` equivalent to advancing `steps` steps at once (supports negative step counts).
- `lcg.invert()` — Returns the inverse `LCG` (`combine(-1)`).

### `Random`

Java-compatible PRNG backed by `LCG`.

- `new Random(seed[, lcg])` — Initializes the PRNG with `seed ^ LCG.JAVA.multiplier` (`seed` must be a `BigInt`, `lcg` defaults to `LCG.JAVA`).
- `rand.next(bits)` — Advances the state and returns the top `bits` bits as a `BigInt`.
- `rand.advance(lcg)` — Advances the internal seed using the given `LCG`.
- `rand.skip(steps)` — Skips `steps` outputs in `O(log |steps|)` using `lcg.combine(steps)`.
- `rand.nextInt([bound])` — Returns a signed 32-bit integer `Number` when `bound` is omitted, or a uniform integer in `[0, bound)` when a positive `bound` is given.
- `rand.nextFloat()` — Returns a float `Number` in `[0, 1)`.
- `rand.nextLong()` — Returns a 64-bit `BigInt` constructed from two 32-bit draws.
- `rand.nextDouble()` — Returns a double-precision `Number` in `[0, 1)`.

### `crackPlayerSeed(bits)`

- `crackPlayerSeed(bits)` — Recovers the internal 48-bit player `Random` seed (`BigInt`) after 20 consecutive 4-bit item-drop angle observations (`bits` array of 20 integers in `0..15`). Returns `0n` if no matching lattice point is found. See `examples/enchant.js` for end-to-end collection from `spawn_entity` velocity packets.

### `enchantments(mcData)`

Creates enchantment table helpers bound to a `minecraft-data` instance:

- `getEnchantmentPower(pos, world)` — Computes active bookshelf power around an enchanting table at `Vec3` `pos` in a `prismarine-world` `world`.
- `getEnchantmentCost(rand, slot, power, item)` — Computes the enchantment level cost offered in `slot` (`0`, `1`, or `2`) for `item` given bookshelf `power` and a `Random` instance seeded with `xpseed`.
- `getEnchantmentList(xpseed, item, slot, level)` — Returns the array of `{ enchant, level }` entries rolled for `item` in `slot` at `level`.
- `findEnchantment(playerSeed, item, power, matching)` — Simulates up to `1,000,000` item-throw RNG advances from `playerSeed` (`BigInt`) until `matching(list)` returns truthy, returning `{ found, slot, xpseed, nThrows }` or `null`.

### `createWorldGenerator(mcData, worldSeed[, dimension])`

Asynchronously loads the WebAssembly biome/structure generator (`dimension` defaults to `'overworld'`, `worldSeed` is a `BigInt`) and returns an `OverworldWorldGenerator`:

- `generator.biomeAt(x, z)` — Returns the numeric biome ID at biome coordinates `(x, z)`.
- `generator.scaledBiomeAt(scale, x, z)` — Samples the biome layer stack at the given layer `scale`.
- `generator.getKnownStructures()` — Lists structure names supported for `mcData`'s version (including `'stronghold'` and `'buried_treasure'`).
- `generator.getStructures(x0, z0, x1, z1, structureType)` — Returns generated structure positions `{ x, z }` inside the block/chunk bounding region depending on `structureType`.
- `generator.getStrongholds()` — Returns all stronghold chunk coordinates `{ x, z }` for the world seed.
- `generator.getTreasuresInArea(x0, z0, x1, z1)` — Returns buried treasure block coordinates `{ x, z }` for chunks `(x0..x1, z0..z1)` (`1.13+`).
- `generator.getRegionSeed(regionX, regionZ, salt)` — Computes the regional structure `BigInt` seed.
- `generator.delete()` — Releases the underlying WebAssembly `OverworldBiomeProvider` allocation.
