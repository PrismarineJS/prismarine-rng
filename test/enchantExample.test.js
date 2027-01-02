/* eslint-env jest */
const assert = require('assert')
const mcData = require('minecraft-data')('1.16.4')
const Item = require('prismarine-item')('1.16.4')
const { enchantments } = require('prismarine-rng')
const {
  isDroppedItemPacket,
  extractThrowBitsFromVelocity,
  parseEnchantCommand,
  planTargetEnchantment
} = require('../examples/enchant')

describe('enchant example helpers (#4)', () => {
  test('detects dropped item entities across legacy object IDs and modern entity tables', () => {
    const itemEntity = mcData.entitiesByName.item
    assert.strictEqual(isDroppedItemPacket(mcData, { type: itemEntity.id }), true)
    assert.strictEqual(isDroppedItemPacket(mcData, { type: 99999 }), false)

    const legacyMcData = {
      entitiesByName: {},
      objects: { 2: { name: 'item_stack' } },
      entities: {}
    }
    assert.strictEqual(isDroppedItemPacket(legacyMcData, { type: 2 }), true)
    assert.strictEqual(isDroppedItemPacket(legacyMcData, { type: 10 }), false)

    const internalIdMcData = {
      entitiesByName: { item: { id: 45, internalId: 37 } },
      objects: {},
      entities: {}
    }
    assert.strictEqual(isDroppedItemPacket(internalIdMcData, { type: 37 }), true)
    assert.strictEqual(isDroppedItemPacket(internalIdMcData, { type: 45 }), true)
  })

  test('extracts 4-bit angular throw nibble and parses interactive chat commands', () => {
    const nibble = extractThrowBitsFromVelocity(1000, 1000)
    assert.ok(Number.isInteger(nibble) && nibble >= 0 && nibble <= 15)

    assert.deepStrictEqual(parseEnchantCommand('status'), { action: 'status' })
    assert.deepStrictEqual(parseEnchantCommand('crack'), { action: 'crack' })
    assert.deepStrictEqual(parseEnchantCommand('find minecraft:sharpness 4'), {
      action: 'find',
      enchantName: 'sharpness',
      minLevel: 4
    })
    assert.deepStrictEqual(parseEnchantCommand('enchant unbreaking'), {
      action: 'enchant',
      enchantName: 'unbreaking',
      minLevel: 1
    })
    assert.strictEqual(parseEnchantCommand('hello world'), null)
  })

  test('plans throw count and table slot for a requested enchantment from a cracked seed', () => {
    const Enchantments = enchantments(mcData)
    const sword = new Item(mcData.itemsByName.diamond_sword.id, 1)
    const plan = planTargetEnchantment(Enchantments, mcData, 0x484b921be1c6n, sword, 15, 'sharpness', 4)
    assert.ok(plan)
    assert.strictEqual(plan.slot, 2)
    assert.ok(plan.nThrows >= 0)
    assert.ok(plan.found.some((e) => e.enchant.name === 'sharpness' && e.level >= 4))
    assert.strictEqual(planTargetEnchantment(Enchantments, mcData, 0x484b921be1c6n, sword, 15, 'nonexistent_enchant', 1), null)
  })
})
