const { Random, LCG, crackPlayerSeed, enchantments } = require('prismarine-rng')
const { once } = require('events')

const CRACK_SAMPLE_THROWS = 20
const DEFAULT_MAX_CRACK_ATTEMPTS = 5

function wait (ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isDroppedItemPacket (mcData, packet) {
  if (!packet || packet.type === undefined || packet.type === null) return false
  if (mcData) {
    const entitiesByName = mcData.entitiesByName || {}
    const itemEntity = entitiesByName.item || entitiesByName.Item || entitiesByName.item_stack
    if (itemEntity) {
      if (packet.type === itemEntity.id || (itemEntity.internalId !== undefined && packet.type === itemEntity.internalId)) {
        return true
      }
    }
    if (mcData.objects && mcData.objects[packet.type] && mcData.objects[packet.type].name === 'item_stack') {
      return true
    }
    if (mcData.entities && mcData.entities[packet.type]) {
      const entityName = mcData.entities[packet.type].name
      if (entityName === 'item' || entityName === 'Item' || entityName === 'item_stack') {
        return true
      }
    }
  }
  return false
}

function extractThrowBitsFromVelocity (velocityX, velocityZ) {
  const randFloat = Math.atan2(velocityZ, velocityX) / 6.2831855
  const randBits = randFloat * (1 << 24)
  return (randBits >> (24 - 4)) & 0xF
}

function advanceDropRngCalls (rand, throwsCount) {
  for (let i = 0; i < throwsCount; i++) {
    rand.nextInt()
    rand.nextInt()
    rand.nextInt()
    rand.nextInt()
  }
}

function parseEnchantCommand (message) {
  if (typeof message !== 'string') return null
  const parts = message.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return null
  const action = parts[0].toLowerCase()
  if (action === 'crack' || action === 'status') {
    return { action }
  }
  if ((action === 'find' || action === 'enchant') && parts.length >= 2) {
    const enchantName = parts[1].toLowerCase().replace(/^minecraft:/, '')
    const parsedLevel = parts[2] !== undefined ? parseInt(parts[2], 10) : 1
    const minLevel = Number.isInteger(parsedLevel) && parsedLevel > 0 ? parsedLevel : 1
    return { action, enchantName, minLevel }
  }
  return null
}

function planTargetEnchantment (Enchantments, mcData, playerSeed, item, power, enchantName, minLevel = 1) {
  if (!mcData.enchantmentsByName || !mcData.enchantmentsByName[enchantName]) {
    return null
  }
  return Enchantments.findEnchantment(playerSeed, item, power, (list) => {
    return list.some((entry) => entry && entry.enchant && entry.enchant.name === enchantName && entry.level >= minLevel)
  })
}

function startEnchantBot (options = {}) {
  const mineflayer = require('mineflayer')
  const bot = mineflayer.createBot({
    host: options.host || 'localhost',
    port: options.port || 25565,
    username: options.username || 'RngWizard',
    version: options.version || '1.16.4'
  })

  const maxCrackAttempts = options.maxCrackAttempts || DEFAULT_MAX_CRACK_ATTEMPTS
  let bits = []
  let playerSeed = 0n
  let rand = null
  let cracking = false
  let crackAttempts = 0

  bot.once('spawn', async () => {
    const mcData = require('minecraft-data')(bot.version)
    const Enchantments = enchantments(mcData)
    const tossItemId = mcData.itemsByName.stone ? mcData.itemsByName.stone.id : 1

    function getTableAndPower () {
      const tableBlock = bot.findBlock({ matching: mcData.blocksByName.enchanting_table.id, maxDistance: 32 })
      if (!tableBlock) return { tableBlock: null, power: 0 }
      const power = Enchantments.getEnchantmentPower(tableBlock.position, bot.world)
      return { tableBlock, power }
    }

    function findUnenchantedDiamondSword (windowOrInventory) {
      for (const item of windowOrInventory.items()) {
        const ench = item.nbt && item.nbt.value && item.nbt.value.Enchantments
        const hasEnchants = ench && Array.isArray(ench.value && ench.value.value) && ench.value.value.length > 0
        if (item.type === mcData.itemsByName.diamond_sword.id && !hasEnchants) {
          return item
        }
      }
      return null
    }

    async function tossItems (count) {
      await bot.look(0, -Math.PI / 2, true)
      for (let i = 0; i < count; i++) {
        await bot.toss(tossItemId, null, 1)
      }
    }

    async function runCrackAttempt () {
      if (cracking) return
      cracking = true
      bits = []
      rand = null
      playerSeed = 0n
      crackAttempts++
      console.log(`Starting player seed crack attempt ${crackAttempts}/${maxCrackAttempts}...`)
      await tossItems(CRACK_SAMPLE_THROWS)
    }

    async function enchantTarget (enchantName, minLevel) {
      if (!rand) {
        bot.chat('Player seed is not cracked yet; say "crack" first.')
        return
      }
      const { tableBlock, power } = getTableAndPower()
      if (!tableBlock) {
        bot.chat('No enchanting_table found within 32 blocks.')
        return
      }
      const Item = require('prismarine-item')(bot.version)
      const probeSword = new Item(mcData.itemsByName.diamond_sword.id, 1)
      const currentRawSeed = rand.seed ^ LCG.JAVA.multiplier
      const plan = planTargetEnchantment(Enchantments, mcData, currentRawSeed, probeSword, power, enchantName, minLevel)
      if (!plan) {
        bot.chat(`Could not find ${enchantName} >= ${minLevel} at power ${power}.`)
        return
      }

      const summary = plan.found.map((e) => `${e.enchant.name} ${e.level}`).join(', ')
      bot.chat(`Found ${summary} in slot ${plan.slot} after ${plan.nThrows} item throws.`)

      if (plan.nThrows > 0) {
        await tossItems(plan.nThrows)
        await wait(500)
      }

      const enchantingTable = await bot.openEnchantmentTable(tableBlock)
      try {
        const lapis = enchantingTable.findInventoryItem(mcData.itemsByName.lapis_lazuli.id)
        const sword = findUnenchantedDiamondSword(enchantingTable)
        if (!lapis || !sword) {
          bot.chat('Missing lapis_lazuli or unenchanted diamond_sword.')
          return
        }
        await enchantingTable.putLapis(lapis)
        await enchantingTable.putTargetItem(sword)
        if (!enchantingTable.enchantments[0].level && !enchantingTable.enchantments[1].level && !enchantingTable.enchantments[2].level) {
          await once(enchantingTable, 'ready')
        }
        await enchantingTable.enchant(plan.slot)
        await enchantingTable.takeTargetItem()
        rand.nextInt()
        bot.chat(`Enchanted diamond_sword with ${summary}!`)
      } finally {
        enchantingTable.close()
      }
    }

    bot._client.on('spawn_entity', async (packet) => {
      if (!isDroppedItemPacket(mcData, packet)) return
      const value = extractThrowBitsFromVelocity(packet.velocityX, packet.velocityZ)

      if (cracking) {
        bits.push(value)
        if (bits.length < CRACK_SAMPLE_THROWS) return
        cracking = false

        const cracked = crackPlayerSeed(bits)
        if (cracked === 0n) {
          console.log(`Seed crack attempt ${crackAttempts} failed (seed === 0n).`)
          if (crackAttempts < maxCrackAttempts) {
            bot.chat(`Seed crack failed (attempt ${crackAttempts}/${maxCrackAttempts}), retrying...`)
            await wait(1000)
            await runCrackAttempt()
          } else {
            bot.chat('Seed crack failed after maximum retries; say "crack" to try again.')
          }
          return
        }

        playerSeed = cracked
        rand = new Random(playerSeed ^ LCG.JAVA.multiplier)
        rand.nextInt()
        rand.nextInt()
        crackAttempts = 0
        console.log('Cracked player RNG seed:', rand.seed.toString(16))
        bot.chat('Player seed cracked! Commands: status | crack | find <enchant> [level] | enchant <enchant> [level]')
      } else if (rand) {
        advanceDropRngCalls(rand, 1)
      }
    })

    bot.on('chat', async (username, message) => {
      if (username === bot.username) return
      const cmd = parseEnchantCommand(message)
      if (!cmd) return

      if (cmd.action === 'status') {
        const { power } = getTableAndPower()
        bot.chat(rand ? `Seed cracked (0x${rand.seed.toString(16)}), table power=${power}` : `Seed not cracked (samples=${bits.length}/${CRACK_SAMPLE_THROWS})`)
      } else if (cmd.action === 'crack') {
        crackAttempts = 0
        await runCrackAttempt()
      } else if (cmd.action === 'find') {
        if (!rand) {
          bot.chat('Player seed is not cracked yet; say "crack" first.')
          return
        }
        const { power } = getTableAndPower()
        const Item = require('prismarine-item')(bot.version)
        const probeSword = new Item(mcData.itemsByName.diamond_sword.id, 1)
        const currentRawSeed = rand.seed ^ LCG.JAVA.multiplier
        const plan = planTargetEnchantment(Enchantments, mcData, currentRawSeed, probeSword, power, cmd.enchantName, cmd.minLevel)
        if (!plan) {
          bot.chat(`No roll found for ${cmd.enchantName} >= ${cmd.minLevel} (power=${power}).`)
        } else {
          const summary = plan.found.map((e) => `${e.enchant.name} ${e.level}`).join(', ')
          bot.chat(`Predicted ${summary} at slot ${plan.slot} in ${plan.nThrows} throws (power=${power}).`)
        }
      } else if (cmd.action === 'enchant') {
        await enchantTarget(cmd.enchantName, cmd.minLevel)
      }
    })

    bot.chat(`/clear ${bot.username}`)
    bot.chat(`/give ${bot.username} minecraft:stone 64`)
    bot.chat(`/give ${bot.username} minecraft:diamond_sword 5`)
    bot.chat(`/give ${bot.username} minecraft:lapis_lazuli 64`)
    bot.chat(`/xp set ${bot.username} 999 levels`)
    await wait(1000)
    await runCrackAttempt()
  })

  return bot
}

if (require.main === module) {
  startEnchantBot()
}

module.exports = {
  CRACK_SAMPLE_THROWS,
  DEFAULT_MAX_CRACK_ATTEMPTS,
  isDroppedItemPacket,
  extractThrowBitsFromVelocity,
  advanceDropRngCalls,
  parseEnchantCommand,
  planTargetEnchantment,
  startEnchantBot
}
